import { eq, inArray } from 'drizzle-orm'
import { FileText, Image as ImageIcon, Inbox, Mail, Palette, Trash2 } from 'lucide-react'
import * as z from 'zod'
import { fieldErrors, refuse } from '@rsc-kit/core/action'
import Link from '@rsc-kit/core/Link'
import { redirect } from '@rsc-kit/core/redirect'
import { defineResource } from '@rsc-kit/press'
import { definePanel } from '@rsc-kit/press/admin'
import { shadcn } from '@rsc-kit/press/shadcn'
import { currentUser, SIGN_OUT } from '@/auth'
import { database } from '@/db'
import { deletedPages, images, messages, pages, signups, waiting, type DeletedPage, type Image, type Message, type Page, type Signup } from '@/db/schema'
import { env } from '@/env'
import { DAYS_KEPT, deletePage, restorable, restorePage } from '@/site/deleted'
import { deleteImage } from '@/site/images'
import { layouts, type Layout } from '@/site/layouts'
import { addressOf, copyPage, createPage, pageById, savePage, statusOf, type Saved } from '@/site/pages'
import { bucket, hasBucket, IMAGES, LARGEST } from '@/site/storage'
import { waitingFor } from '@/site/waiting'
import { ImageUpload } from './image-upload'
import { rows } from './rows'

const saved = (result: Saved): Page => {
  if ('page' in result) return result.page
  return fieldErrors({ [result.field === 'slug' ? 'slug' : 'title']: result.refused })
}

const editorOf = (page: Page) => `/admin/pages/${page.id}` as const
// A page added later is an About or a Services more often than a second home: blank until another is picked.
const layoutNames: [Layout, ...Layout[]] = ['blank', ...(Object.keys(layouts) as Layout[]).filter((name) => name !== 'blank')]

/** Deletes pages, as whoever is signed in. */
async function deletePages(gone: ListedPage[]): Promise<void> {
  const user = await currentUser()
  if (!user) refuse('Sign in again to delete.')
  for (const { id } of gone) await deletePage(id, user)
}
const KEPT = `can be restored from Deleted pages for ${DAYS_KEPT} days.`

// A new page is named and given a layout here; its edit page is the visual
// editor (src/app/admin/pages/[id]/page.tsx), which wins over the panel's.
type ListedPage = Page & { waiting?: boolean }
const pageRows = rows<ListedPage>(pages)

const pagesResource = defineResource<ListedPage>()({
  name: 'pages',
  key: 'id',
  title: 'title',
  icon: FileText,
  table: (col) => [
    col
      .text('title')
      .searchable()
      .sortable()
      .cell((_, row) => <Link href={editorOf(row)} className="underline-offset-4 hover:underline">{row.title}</Link>),
    col.text('slug').label('Address').searchable().sortable().cell((_, row) => addressOf(row.slug)),
    col.text('published').label('Status').sortable().cell((_, row) => `${statusOf(row)}${row.waiting ? ', changes waiting' : ''}`),
    col.date('updatedAt').label('Last saved').sortable(),
  ],
  form: z.object({
    title: z.string().trim().min(1).max(200),
    slug: z.string().trim().min(1).max(200),
    layout: z.enum(layoutNames),
  }),
  fields: {
    slug: { label: 'Address', description: 'Without the leading slash: about, or pricing/teams. home is the front page.' },
    layout: { label: 'Start from', options: layoutNames.map((value) => ({ value, label: layouts[value].label })) },
  },
  // A copy to start another page from: keep a few unpublished ones as layouts.
  rowActions: [
    {
      name: 'duplicate',
      label: 'Duplicate',
      input: z.object({ title: z.string().trim().min(1).max(200), slug: z.string().trim().min(1).max(200) }),
      fields: { slug: { label: 'Address', description: 'Without the leading slash. The copy starts unpublished.' } },
      describe: (row: Page) => `A copy of ${row.title}, with its blocks and look.`,
      values: (row: Page) => ({ title: `${row.title} (copy)`, slug: `${row.slug}-copy` }),
      run: async (row: Page, _context, input: { title: string; slug: string }) => {
        const copy = await copyPage(row.id, input)
        if ('refused' in copy) return fieldErrors({ [copy.field === 'slug' ? 'slug' : 'title']: copy.refused })
        return `Copied to ${addressOf(copy.page.slug)}, unpublished.`
      },
    },
    { name: 'remove', label: 'Delete', destructive: true, confirm: `It leaves the site now, and ${KEPT}`, done: 'deleted', run: (row: ListedPage) => deletePages([row]) },
  ],
  bulkActions: [{ name: 'remove', label: 'Delete', destructive: true, confirm: `They leave the site now, and ${KEPT}`, done: 'deleted', run: deletePages }],
  // press's own Delete says that it is for good: the ones above say what happens
  can: { delete: false },
  source: {
    ...pageRows,
    async list(query) {
      const listed = await pageRows.list(query)
      if (listed.rows.length === 0) return listed
      const held = await database().select({ id: waiting.pageId }).from(waiting).where(inArray(waiting.pageId, listed.rows.map(({ id }) => id)))
      const ids = new Set(held.map(({ id }) => id))
      return { ...listed, rows: listed.rows.map((page) => ({ ...page, waiting: ids.has(page.id) })) }
    },
    // Straight into the editor: a page that was only named is not finished.
    create: async ({ title, slug, layout }) =>
      redirect(editorOf(saved(await createPage({ title, slug, description: '', shareImage: '', css: '', published: false, content: layouts[layout].content(title) })))),
    update: async (id, { title, slug }) => {
      const [page, user] = await Promise.all([pageById(id), currentUser()])
      if (!user) return fieldErrors({ title: 'Sign in again to save.' })
      if (!page) return fieldErrors({ title: 'This page was deleted.' })
      // a save here would drop them unseen
      if (await waitingFor(id)) return fieldErrors({ title: 'This page has changes waiting. Rename it in the editor.' })
      // its CSS as it is: renaming a page changes nothing else
      return saved(await savePage(id, page.version, { ...page, title, slug }, user))
    },
    delete: () => Promise.reject(new Error('pages are deleted by the actions above')),
  },
})

const { id, title, slug, by, createdAt } = deletedPages
const deletedResource = defineResource<DeletedPage>()({
  name: 'deleted',
  label: 'Deleted pages',
  singular: 'Deleted page',
  key: 'id',
  title: 'title',
  icon: Trash2,
  description: `Pages deleted in the last ${DAYS_KEPT} days. A restored one is as it was, with its earlier versions.`,
  table: (col) => [
    col.text('title').searchable().sortable(),
    col.text('slug').label('Address').searchable().sortable().cell((_, row) => addressOf(row.slug)),
    col.text('by').label('Deleted by').sortable(),
    col.date('createdAt').label('Deleted').sortable(),
  ],
  form: z.object({ title: z.string() }),
  can: { create: false, update: false },
  rowActions: [
    {
      name: 'restore',
      label: 'Restore',
      input: z.object({ slug: z.string().trim().min(1).max(200) }),
      fields: { slug: { label: 'Address', description: 'Without the leading slash. Change it if another page is there now.' } },
      describe: (row: DeletedPage) => `${row.title} comes back as it was. If visitors could see it, they can again.`,
      values: (row: DeletedPage) => ({ slug: row.slug }),
      run: async (row: DeletedPage, _context, input: { slug: string }) => {
        const back = await restorePage(row.id, input.slug)
        if ('refused' in back) return fieldErrors({ slug: back.refused })
        return `Restored to ${addressOf(back.page.slug)}.`
      },
    },
  ],
  source: {
    ...rows<DeletedPage>(deletedPages, { columns: { id, title, slug, by, createdAt }, only: restorable }),
    create: () => Promise.reject(new Error('a page is here once it is deleted')),
    update: () => Promise.reject(new Error('a deleted page is not edited')),
    delete: async (gone) => {
      await database().delete(deletedPages).where(eq(id, gone))
    },
  },
})

const signupsResource = defineResource<Signup>()({
  name: 'signups',
  label: 'Sign-ups',
  singular: 'Sign-up',
  key: 'id',
  title: 'email',
  icon: Mail,
  description: 'Everyone who left their email in a sign-up form.',
  table: (col) => [col.text('email').searchable().sortable(), col.date('createdAt').label('Joined').sortable()],
  form: z.object({ email: z.email() }),
  can: { create: false, update: false },
  export: true,
  source: {
    ...rows<Signup>(signups),
    create: () => Promise.reject(new Error('sign-ups come from the site')),
    update: () => Promise.reject(new Error('sign-ups come from the site')),
    delete: async (id) => {
      await database().delete(signups).where(eq(signups.id, id))
    },
  },
})

const messagesResource = defineResource<Message>()({
  name: 'messages',
  key: 'id',
  title: 'name',
  icon: Inbox,
  description: 'What visitors sent with a contact form. Reply to them by email.',
  table: (col) => [
    col.text('name').searchable().sortable(),
    col.text('email').searchable().sortable().cell((_, row) => <a href={`mailto:${row.email}`} className="underline-offset-4 hover:underline">{row.email}</a>),
    col.text('message').searchable(),
    col.text('page').label('From page').sortable(),
    col.date('createdAt').label('Sent').sortable(),
  ],
  form: z.object({ name: z.string(), email: z.email(), message: z.string() }),
  can: { create: false, update: false },
  export: true,
  source: {
    ...rows<Message>(messages),
    create: () => Promise.reject(new Error('messages come from the site')),
    update: () => Promise.reject(new Error('messages come from the site')),
    delete: async (id) => {
      await database().delete(messages).where(eq(messages.id, id))
    },
  },
})

const imagesResource = defineResource<Image>()({
  name: 'images',
  key: 'id',
  title: 'name',
  icon: ImageIcon,
  description: 'Images you have uploaded. One that a page shows can only be deleted once it is off that page.',
  table: (col) => [
    col.text('url').label('Image').cell((_, row) => <img src={row.url} alt="" loading="lazy" className="h-10 rounded" />),
    col.text('name').searchable().sortable(),
    col.date('createdAt').label('Added').sortable(),
  ],
  form: z.object({ name: z.string().trim().min(1).max(300), url: z.string() }),
  fields: { url: { type: 'custom', component: ImageUpload, label: 'Image', storage: bucket, accept: IMAGES, maxSize: LARGEST } },
  can: { create: hasBucket },
  source: {
    ...rows<Image>(images),
    create: async (values) => (await database().insert(images).values(values).returning())[0],
    update: async (id, values) => (await database().update(images).set(values).where(eq(images.id, id)).returning())[0],
    delete: deleteImage,
  },
})

export const panel = definePanel({
  path: '/admin',
  title: env.SITE_TITLE ?? 'Site',
  resources: [pagesResource, signupsResource, messagesResource, imagesResource, deletedResource],
  // the look of the whole site: src/app/admin/settings/page.tsx
  nav: [{ label: 'Site settings', href: 'settings', icon: Palette }],
  theme: shadcn,
  authorize: async () => !!(await currentUser()),
  user: currentUser,
  // homeport's sign-out for this address, then back to /
  signOut: () => redirect(SIGN_OUT),
})

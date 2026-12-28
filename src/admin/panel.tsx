import { eq, inArray } from 'drizzle-orm'
import { Copy, CornerDownRight, FileText, Image as ImageIcon, Import, Inbox, Mail, Palette, Sparkles, Trash2, Undo2 } from 'lucide-react'
import * as z from 'zod'
import { fieldErrors, refuse } from '@rsc-kit/core/action'
import Link from '@rsc-kit/core/Link'
import { redirect } from '@rsc-kit/core/redirect'
import { defineResource } from '@rsc-kit/press'
import { definePanel } from '@rsc-kit/press/admin'
import { shadcn } from '@rsc-kit/press/shadcn'
import { currentUser, SIGN_OUT } from '@/auth'
import { database } from '@/db'
import { deletedPages, images, messages, pages, redirects, signups, waiting, type DeletedPage, type Image, type Message, type Page, type Redirect, type Signup } from '@/db/schema'
import { env } from '@/env'
import { DAYS_KEPT, deletePage, restorable, restorePage } from '@/site/deleted'
import { deleteImage } from '@/site/images'
import { layouts, type Layout } from '@/site/layouts'
import { addressOf, copyPage, createPage, pageById, savePage, statusOf, type Saved } from '@/site/pages'
import { listed, removeRedirect, saveRedirect } from '@/site/redirects'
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
    layout: z.enum(layoutNames).default('blank'),
  }),
  fields: {
    slug: { label: 'Address', description: 'Without the leading slash: about, or pricing/teams. home is the front page.' },
    layout: { label: 'Start from', options: layoutNames.map((value) => ({ value, label: layouts[value].label })) },
  },
  // A copy to start another page from: keep a few unpublished ones as layouts.
  rowActions: [
    {
      name: 'duplicate',
      icon: Copy,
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
  ],
  deleteConfirm: `Off the site now, and in Deleted pages for ${DAYS_KEPT} days if you want it back.`,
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
    delete: async (id) => {
      const user = await currentUser()
      if (!user) refuse('Sign in again to delete.')
      await deletePage(id, user)
    },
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
      icon: Undo2,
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

const redirectRows = rows<Redirect>(redirects)
const savedRedirect = async (id: string | null, typed: { from: string; to: string }) => {
  const result = await saveRedirect(id, typed)
  return 'redirect' in result ? result.redirect : fieldErrors({ [result.field]: result.refused })
}
const redirectsResource = defineResource<Redirect>()({
  name: 'redirects',
  key: 'id',
  title: 'from',
  icon: CornerDownRight,
  description: 'Old addresses, and where their visitors go now. When you change a live page’s address, its old one is added here by itself.',
  table: (col) => [col.text('from').label('Old address').searchable().sortable(), col.text('to').label('Goes to'), col.date('createdAt').label('Added').sortable()],
  form: z.object({ from: z.string().trim().min(1).max(1000), to: z.string().trim().min(1).max(1000) }),
  fields: {
    from: { label: 'Old address', placeholder: '/2023/05/hello' },
    to: { label: 'Goes to', placeholder: '/blog/hello', description: 'A page here, like /about, or a full address on another site. If the page moves later, this follows it.' },
  },
  source: {
    async list(query) {
      const found = await redirectRows.list(query)
      return { ...found, rows: await listed(found.rows) }
    },
    async find(id) {
      const found = await redirectRows.find(id)
      return found && (await listed([found]))[0]
    },
    create: (typed) => savedRedirect(null, typed),
    update: savedRedirect,
    delete: removeRedirect,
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
  resources: [pagesResource, signupsResource, messagesResource, imagesResource, redirectsResource, deletedResource],
  // src/app/admin/settings and src/app/admin/import, and where homeport connects an AI app to this site (src/mcp)
  nav: [
    { label: 'Site settings', href: 'settings', icon: Palette },
    { label: 'Move from WordPress', href: 'import', icon: Import },
    { label: 'Connect your AI', href: 'https://app.homeport.sh/?go=ai-apps', icon: Sparkles },
  ],
  theme: shadcn,
  authorize: async () => !!(await currentUser()),
  user: currentUser,
  // homeport's sign-out for this address, then back to /
  signOut: () => redirect(SIGN_OUT),
})

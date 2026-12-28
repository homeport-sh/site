/** A number of them, in words: 1 post, 1,204 posts. */
export const several = (n: number, one: string) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`

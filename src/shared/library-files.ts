// Outcome of one item in a copy or move of the material library (operations live in main
// `library-files.ts`, the operator's confirmation in renderer `library-place.ts`).
export type PlacementResult = {
  success: boolean
  name: string
  error?: string
  /** The destination folder already holds an item with this name; nothing was written. */
  exists?: boolean
  isFolder?: boolean
  /** Source and destination are one item, so there was nothing to copy. */
  same?: boolean
  newPath?: string
}

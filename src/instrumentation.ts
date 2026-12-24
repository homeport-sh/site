// Runs once, before anything else. Importing env here means a missing
// variable stops the server from starting rather than reaching a visitor.
import './env'
import { installVersionSource } from '@rsc-kit/core/changed'
import { versions } from './versions'

export function register() {
  installVersionSource(versions)
}

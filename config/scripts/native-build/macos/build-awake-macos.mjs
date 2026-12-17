#!/usr/bin/env node
import { buildSwiftCliHelper } from './swift-cli-helper-macos.mjs'

buildSwiftCliHelper({
  nativeDir: 'awake-macos',
  executable: 'orca-awake',
  argv: process.argv.slice(2)
})

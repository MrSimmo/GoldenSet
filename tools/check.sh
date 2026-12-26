#!/bin/sh
# Syntax check of every module, in parallel. Takes about a second.
find src tools tests -name '*.js' -o -name '*.mjs' | xargs -P 8 -n 1 node --check

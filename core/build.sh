#!/bin/sh
# Builds the WebAssembly module into the app. Needs: rustup target add wasm32-unknown-unknown
set -e
cd "$(dirname "$0")"
RUSTFLAGS="-C target-feature=+simd128" cargo build --release --lib --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/coldshell_core.wasm ../app/public/data/core.wasm
ls -l ../app/public/data/core.wasm

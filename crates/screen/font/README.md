# Spleen font sheets

Use `sheet.json` with the three PNG files. Keep the [license](LICENSE) with them.

1. Choose `ratios["1"]`, `ratios["1.5"]`, `ratios["2"]` or `ratios["3"]`. Load its `file`.
2. Look up the Unicode value from `Table::picture(byte)` in `codepoints`. Its zero-based index is `i`.
3. If the picture is absent, use the emulator's glyph for this byte and table. For example, CP860 bytes 16, 17 and 28 need that fallback.
4. Take a tile of `width` by `height` pixels. Its left edge is `(i % columns) * width`. Its top is `floor(i / columns) * height`.
5. Paint the cell background. Tint the white pixels with the foreground colour. The rest are transparent.
6. Multiply each tile dimension by `scale` with smoothing off. At ratio 3, each source pixel fills a 2 by 2 square.

## Rebuild

Use [Spleen 2.3.0](https://github.com/fcambus/spleen/tree/2.3.0).
Put its `LICENSE`, `spleen-8x16.bdf`, `spleen-12x24.bdf` and `spleen-16x32.bdf` together in a source directory.
From the repo root, run the following commands with that path.

```sh
python3 -I crates/screen/font/build.py "$source_directory"
rustup run stable cargo test -p screen --locked --test font
```

The build checks the source hashes. The test unpacks the PNG pixels and checks every tile against the original bitmap digest.

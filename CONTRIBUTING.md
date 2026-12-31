# Contributing

Bug reports, ideas, translations, and code are welcome, in English or Indonesian.

## Code

AI agents and people alike: [AGENTS.md](AGENTS.md) says where everything is.

1. For anything larger than a small fix, [open an issue](https://github.com/putrajam/flow-browser/issues/new/choose) first, so we can agree on the approach.
2. Fork the repository and make your change on a branch. Keep it to one thing.
3. Run `cargo test`. If you changed `ui/`, also run the matching test in `alat/uji/`, after `cargo build`.
4. Open a pull request that says what changed and why.

Tests in `alat/uji/` start Flow with a temporary profile. Your own profile is not touched.

## Translations

`bahasa/en.tsv` holds the English text, one line per string: the Indonesian original, a tab, then the translation. Keep `{0}`, `{1}`, and `\n` in place.

The other languages are generated from it by a machine, so don't edit their `.tsv` files. Correct a single term in `bahasa/istilah.txt` instead, or open an issue that names the wrong text and the right one.

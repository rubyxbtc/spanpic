# Reporting a security problem

Please email [Langit Tahta Widodo](mailto:elangblogwp@gmail.com) privately. Include the affected version or commit, how you opened SpanPic, the impact and the smallest steps that reproduce it. A made-up trace is ideal. Leave out passwords, API keys, private paths and customer data. Keep exploit details out of public issues while a fix is being prepared.

If a credential has already been exposed, revoke or rotate it with the provider. Removing a report cannot recall copies.

## Handling reports

- Open HTML only from sources you trust. A saved report can contain executable JavaScript and recorded data even when opened offline. For unfamiliar input, ask for JSON and load it into your own copy of SpanPic.
- Inspect exports before sharing. Names, URLs, errors, screenshots and free text can identify people or services. Masking can miss details that matter to you.
- Keep local listeners on a trusted machine. Use a dedicated directory for the [agent server](integrations/agent/README.md). A connected assistant can forward tool output to its provider.
- Review a project before running commands in it. In CI, use synthetic fixtures, read-only tokens and pinned dependencies when testing pull requests.
- Download from [GitHub Releases](https://github.com/rubyxbtc/spanpic/releases). Compare checksums with a trusted copy. A matching hash verifies the bytes. It cannot establish who published them. See the [desktop guide](DESKTOP.md) for signing limitations.

## Bahasa Indonesia

Laporkan masalah keamanan secara pribadi ke [pengelola](mailto:elangblogwp@gmail.com). Sebutkan versi, dampak, dan langkah untuk mengulang masalah dengan data buatan. Jika kunci akses sudah tersebar, segera cabut atau ganti. Periksa isi laporan sebelum membagikannya. Buka HTML hanya dari sumber tepercaya.

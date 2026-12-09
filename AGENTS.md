# Personal Hub

- Build from scratch. Do not use, inspect, or import the previous prototype or ZIP.
- Never use Tinyfish.
- Run tests only on the user's own local computer. Do not run tests in hosted agent environments, GitHub Actions, CI, or remote browsers. Provide Windows commands instead; never report unexecuted tests as passing.
- No test workflows. Do not enable Pages or publish the site without the user's instruction.
- Runtime is plain HTML/CSS/browser ES modules in `docs/`. No build step, runtime dependencies, backend, telemetry, paid services, or API keys.
- Target iPhone 8 / iOS 16.7.16. Use feature detection and document actual platform limitations.
- All product UI is English and dark mode only. Use native elements and textContent for untrusted data.
- User data stays in browser storage except explicitly approved low-sensitivity lists and purchase records in docs/data/. These files are public. Never commit credentials, receipt images, payment details, personal identifiers, or full backups.
- Domain logic belongs in `docs/src/domain.js`, validation in `schema.js`, browser effects in separate modules. Update `docs/sw.js` shell version and asset list when modifying shipped files.
- Keep backup schema compatible within version 1; incompatible changes require an explicit migration.

# Change Log

## [0.0.5] - 2026-12-15

### Added

- Use the first matching `markdown.copyFiles.destination` rule for image folders and filenames. Documents without a matching rule use MarkDump's existing folder settings.

### Fixed

- Respect the folder selected in the prompt and cancel cleanly when the prompt is dismissed.
- Download repeated URLs once, update only image links and support undo. Stop editing if the document changes during a download.

### Security

- Require a trusted workspace and restrict image downloads and redirects to public HTTP and HTTPS destinations.
- Limit download sizes and time, derive image extensions from file contents and keep saved files inside the workspace folder.
- Avoid overwriting existing files and remove third-party runtime dependencies.

## [0.0.4]

### Added

- Allow users to customize the default image directory.
- Allow users to choose whether to download silently.
- Implement two image rename rules: `sequence` and `hash`.

### Changed

- Refined certain portions of the text.
  
## [0.0.3] - 2024-12-04

### Added

- Add custom option to select image directory for downloads, contributed by [@Agility6](https://github.com/Agility6) (#1)

## [0.0.2] - 2024-12-03

### Fixed

- Fix command not found error.

### Changed

- Use npm for vsce package.
  
## [0.0.1] - 2024-12-03

### Added

- Implementing core functionality.

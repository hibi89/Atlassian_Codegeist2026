# WhiteTiger AI frontend reference

The owner confirmed both images on 2026-12-09 KST. They supersede the earlier dark R2-B reference for the HAE TrustFlow frontend. HAE TrustFlow remains the name of the Forge app and its installed Jira modules. WhiteTiger AI is the visual brand in the app interface.

| Reference | SHA-256 of the original PNG | Use |
|---|---|---|
| Jira console concept | `0df7c13f8840102d6f4601441256d64d85127eec9b55aeac080cc8a32a15a627` | Charcoal navigation, silver surfaces, panoramic artwork and real session metrics. |
| Product and mobile concept | `cb3f184baf755c8d11914064ca35a2945b115216f8e6b4570817fbbbff2c63d4` | Project overview, five core module cards and a layout that works in a narrow Jira panel. |

The original concepts stay outside the repository. They are design references, and their example numbers, trends, navigation labels, and claims do not represent observed app behavior. The implemented metrics, ProofGraph, workflow, permissions and receipts come from the existing app state. The product introduction is part of the existing project overview.

## Artwork

The built-in ImageGen tool generated the new illustration using a visual description of the two reference images. It contains a white tiger, a moon, mountain silhouettes, and a Korean tiled pavilion in cool ink tones. The tool generated art only, without UI controls, lettering, or metrics. Original output SHA-256 `dc4583b234ef30b9f8f28a1d8b82f89e4ff3bf385090fe03e077ce13ae7ed3da`. The lossily encoded local JPEG is 2098 × 749 pixels, 262003 bytes, SHA-256 `5abd73781e430ac269779b12900df8af4fb932928c0f0000a27d3f0d496611b1`. The two Custom UI resources use the same JPEG via their own relative paths. The existing manifest and CSP are unchanged.

### Generation prompt

> Create a standalone wide decorative hero illustration for the WhiteTiger AI / HAE TrustFlow Forge interface, using the two user-selected reference images in the chat as art direction. Keep the white tiger on the right looking slightly up and left. Render it with finely detailed charcoal stripes, silver-grey and wintry blue ink, a pale moon, soft layered Korean mountain silhouettes, one unobtrusive traditional Korean tiled pavilion, and abstract pale ink clouds. The tiger occupies the rightmost 43 percent; head and eyes fully visible, with vertical breathing room for a short wide interface banner. The left 55 percent falls to pale almost-white mist and distant barely visible ridges, leaving quiet background for live HTML rendered on top. Horizontal panoramic composition around 2.8:1, cinematic Korean ink wash with a restrained cool editorial finish. Generate just the artwork. Do not render any interface chrome, cards, diagrams, words, lettering, numerals, iconography, insignia, logos, seals, borders, or watermark.

## Acceptance

At wide widths, confirm the branded side navigation, hero, four observed metrics, and the plan, ProofGraph and policy panels. At narrow widths, confirm the art, readable cards, keyboard navigation, actual-size graph zoom and fitted overview, and the absence of page overflow. Verify both image copies and rendered dimensions. Capture the rendered app and label local fixture screenshots. Separate independent UX review and live Jira validation remain required.

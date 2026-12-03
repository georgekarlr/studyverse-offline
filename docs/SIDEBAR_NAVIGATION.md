# Responsive sidebar — phase 1

## Goals and decisions

Replace primary horizontal navigation with a composable app shell, preserving all existing routes, membership handling, install-app behavior, study and game runtime logic. Use the existing HoloSpace theme, Lucide icons, focus indicators and light/dark styles. Do not change the game editor or add new game types in this phase. Only the implemented Standard Study Games route appears under Games.

## Cause and solution

The current sticky header has a horizontal route list and a second row on smaller screens. The new shell separates navigation chrome from the mounted workspace, reducing vertical space and enabling hide/show without remounting a view.

| Before | After |
|---|---|
| Horizontal route list and mobile row | Desktop sidebar and mobile drawer |
| Always visible primary navigation | Expanded (240px), collapsed (64px), hidden |
| Games & IDE top-level route | Games → Standard Study Games, same route and editor |
| Focus study hides header/footer | Focus study continues to hide all application navigation |
| No sidebar preference | Validated browser-local preference |

## General and specific logic

- AppShell accepts the existing route, navigation callbacks, focus-study flag and children. The children remain at the same React position; the existing route key controls route changes only.
- Desktop navigation is displayed at the existing xl breakpoint (1280px); narrower viewports use a modal drawer. The modal dialog supports Escape, outside click, Close, route selection and native focus handling. Resizing to desktop closes the drawer.
- Desktop hide/show restores the prior expanded/collapsed state. Invalid or unavailable localStorage falls back to expanded without blocking the application. The preference is device/browser-local, not stored in a Study Set or backup.
- Editor and practice continue to highlight Library; the Games submenu opens the existing Games route. Collapsed icons have accessible labels and titles. There are no inactive future routes.
- The compact header retains dashboard branding, account/membership, connectivity indication and the conditional PWA install action. Create Study Set remains available via sidebar/drawer and Dashboard.
- No game runtime, grading, account authorization, persistence schema, API or dependency changes.

## Architecture

```mermaid
flowchart TD
  A[Workspace existing route state] --> B[AppShell]
  B --> C[Compact header]
  B --> D[Desktop sidebar or mobile dialog]
  D --> E[Shared navigation content]
  B --> F[Stable mounted workspace and footer]
  E --> A
  D --> G[Browser-local sidebar preference]
  A --> H[Existing study and game components]
```

## Implementation and verification

1. Extract route and sidebar state helpers with unit tests.
2. Add shared navigation content, desktop shell and mobile drawer.
3. Connect the existing Workspace routes; keep modals and focus-study behavior intact.
4. Update the in-app manual and repository user manual navigation references.
5. Run the unit suite, typecheck and production PWA build on a full checkout.
6. Manually verify expanded/collapsed/hidden, reload persistence, desktop/mobile breakpoint, drawer dismissal and focus return, dark/light mode, account and install actions, creation and all routes. Verify open editor state survives sidebar changes and immersive study retains its existing viewport, timer and answer behavior. Check narrow widths and wide IDE layouts for overflow.
7. Release only after verification. Reverting the navigation commit requires no database migration.

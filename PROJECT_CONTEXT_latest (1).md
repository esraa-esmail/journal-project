# Journal Project Protocol and Latest Context

**Last updated:** September 30, 2026  
**Project owner:** Esraa Ismail Saad Abdallah Mabrouk

> **Precedence note:** Section 18 and the September 30, 2026 decisions supersede older statements that remove Week, require a separate Calendar page, use `HomePage.jsx`, or require a separate `useAppointmentNotices.ts` file.

## 1. Working Agreement

- Work gradually, one feature at a time.
- Esraa prefers to apply code changes herself when changes are small, with a simple explanation and the common programming term for the operation.
- When a complete replacement is required, provide a downloadable file rather than a very long code block.
- Do not move to a new backend stage before testing and approving the current stage.
- Build and approve the frontend flow before designing or changing its backend.
- Preserve existing working logic when changing only the visual design.
- Do not generate or rewrite the entire project unless explicitly requested.
- Before a meaningful change, identify the affected files and explain why.
- Do not add dependencies without explaining why they are needed.
- Test each feature before calling it complete.

---

## 2. Current Product Direction

The product is a personal digital planner and journaling web application with a soft, mature, feminine visual identity.

The currently approved core flow is:

```text
Login
→ Home
→ Year Vision Board
→ Month
→ Calendar
→ Day
→ Monthly Overview
```

### Important scope decision

The Week page is currently removed from the product flow.

The current planning structure is:

```text
Year → Month → Day
```

The calendar and monthly overview support navigation and review, but they are not separate planning levels.

---

## 3. Current Technology

- React
- TypeScript for most existing pages
- JSX for the new Home page
- Vite
- Tailwind CSS
- React Router
- Supabase Auth, Database, and Storage are already used in parts of the project
- `react-rnd` is used for dragging and resizing Vision Board images
- `lucide-react` is used for icons in the new Home and Vision Board interfaces

### Important package requirement

```bash
npm install lucide-react
```

`react-rnd` is already part of the project.

---

## 4. Visual Identity

Main project colors currently used:

```text
Main dusty rose:     #d4a0ac
Light blush:         #efd4d9
Warm ivory cards:    #fffaf8
Deep mauve:          #744653
Muted rose:          #9b6171
Dark plum text:      #493038
Soft rose borders:   #d5aeb7
```

Visual direction:

- Digital journal rather than admin dashboard
- Mature feminine aesthetic
- Rounded cards
- Soft shadows
- Calm editorial typography
- Lifestyle and journaling imagery
- Images integrated into backgrounds and empty spaces
- Responsive layouts
- Decorative elements should feel intentional, not AI-generated or cluttered

Global heading font should be controlled through the shared CSS token such as `--font-display`, not repeated inline on every heading.

---

## 5. Authentication and Entry Flow

### Intended behavior

Returning user:

```text
Login → Home
```

New user:

```text
Sign up → Welcome / initial setup → Home
```

### Latest Login change

`LoginPage.tsx` was changed so the first successful existing-user login redirect goes to:

```text
/home
```

The new-account onboarding route should remain separate until the user finishes initial setup.

### Important test

Retest both flows independently:

1. Existing account login must open `/home`.
2. New account signup must not skip required onboarding.

---

## 6. Home Dashboard

### Current file

```text
src/pages/HomePage.jsx
```

The Home page was converted from TSX to JSX.

Do not keep both files at the same time:

```text
HomePage.jsx
HomePage.tsx
```

Only the active Home file should remain to avoid ambiguous imports.

### Route behavior

`/home` should be protected but placed outside `MainLayout`, because Home has its own full-height sidebar.

```text
/home → ProtectedRoute → HomePage
```

### Current Home layout direction

The latest Home concept follows an editorial pink journal layout with:

- Permanent narrow sidebar on desktop
- Drawer sidebar on mobile
- Large image-led greeting area
- This Month progress
- Recently Opened
- Score / XP and Level
- Current Streak
- Today’s Tasks count only
- Smart Reminders
- Multiple lifestyle and botanical images distributed throughout the page
- Background imagery in empty spaces

### Home sidebar items

```text
Home
Vision Board / Year Vision
Year
Month
Calendar
Day
Notifications
Settings
```

This navigation must be simplified after the Year Vision Board merge. The final sidebar should not contain separate duplicate destinations for Vision Board and Year.

### Planned Home corrections

Still required:

- Add a clear `Continue` button.
- Decide the correct destination for Continue, likely `/year` during the planning flow.
- Create a real `/notifications` route.
- Move the large Smart Reminders content out of Home and into Notifications.
- Keep only a compact notification indicator or summary on Home.
- Replace placeholder Home data with real data only after the relevant backend models are approved.
- Replace temporary external image URLs with local assets under `public/home/` after design approval.

### Known Notifications bug

The Home sidebar currently links to:

```text
/notifications
```

If that route does not exist, the wildcard route redirects to `/login`.

Required fix:

```text
Create NotificationsPage
Add /notifications route
Move reminders into that page
```

---

## 7. MainLayout

### Current file

```text
src/components/layout/MainLayout.tsx
```

The latest simplified version contains only an `Outlet` and a background wrapper.

Home is outside `MainLayout`, so Home’s sidebar will not duplicate a global sidebar.

Do not add the Home sidebar to `MainLayout` unless the navigation architecture is intentionally redesigned for all pages.

---

## 8. Year Page and Vision Board Merge

### Approved product decision

The Year page itself is the Vision Board.

Do not create a separate Annual Goals page.

The final intent is:

```text
/year → annual Vision Board experience
/vision-board → redirect to /year, or remain only temporarily during migration
```

### Current source page

```text
src/pages/vision-board/VisionBoardPage.tsx
```

The latest Vision Board code preserves the existing Supabase image workflow and adds the Year Vision experience around it.

### Existing Supabase functionality preserved

- Read images from `vision_board_images`
- Generate signed Storage URLs
- Upload files to the `vision-board` bucket
- Save image metadata
- Drag images
- Resize images
- Persist position and size updates
- Delete images from Storage and Database
- Cache image data locally for faster display

### New Year Vision frontend behavior

The latest design adds:

- Header: `My {currentYear} Vision`
- Motivational supporting sentence
- Desktop sidebar and mobile drawer
- Sidebar sections only:
  - Goals
  - Future Messages
- Add Image flow
- Goal title prompt after image selection
- Ability to associate multiple images with the same goal
- Goal list with image counts
- Goal focus mode that dims unrelated images
- Image click display showing its connected goal
- Future Message form
- Specific opening date or period-based opening
- Locked messages before the opening date
- Unlocked content on or after the opening date

### Temporary local-only data

The following are currently stored in `localStorage`, not Supabase:

```text
year-vision-goals
year-vision-image-goals
year-future-messages
```

Only image files and their existing board metadata are currently persisted through Supabase.

### Important backend limitation

Goal relationships and Future Messages are not production-ready because they are local to the browser.

Before calling this feature complete, create a backend model for:

- Vision goals
- Image-to-goal relationship
- Future messages
- Opening date
- User ownership
- Row Level Security
- Home notification when a future message unlocks

### Important migration decision

Before backend implementation, decide whether to:

1. Add `goal_id` directly to `vision_board_images`, or
2. Create a junction table for image-goal relationships.

Because the current requirement is one image belongs to one goal and one goal may have many images, the simplest model is:

```text
vision_goals
vision_board_images.goal_id
```

---

## 9. Month Planning

### Current main file

```text
src/pages/MonthPage.tsx
```

### Existing functionality

- Month navigation
- Date-aware calendar behavior
- Monthly questions and answers
- Monthly goals selected from yearly goals
- Goal steps
- Goal editing and deletion
- Step add, edit, complete, and delete
- Notes
- Dated reminders
- Reminder status and due banner
- Memories with optional images
- Supabase-backed month data in the latest working project versions

### Recent design decisions

- Monthly priorities should be three horizontally arranged numbered fields.
- A long, conventional sidebar may exist on the Month page for future sections.
- The sidebar should be sticky on desktop and collapsible on mobile.
- Step text must not be crossed out unless the step is actually completed.
- Newly inserted steps must start with:

```text
is_done: false
```

### Calendar decision

The calendar should open as a separate page, not as a popover over Month.

Intended route:

```text
/calendar?year=YYYY&month=M
```

Clicking a date should navigate to:

```text
/day?date=YYYY-MM-DD
```

A separate `CalendarPage.tsx` prototype was created, but it still needs to be integrated and tested against the live project files.

---

## 10. Day Page Concept

The approved Day page direction is:

- Selected date from query parameter
- Previous and next day navigation
- Back to calendar or month
- To-do list
- Monthly scheduled steps appearing as daily tasks
- Tasks added only for the selected day
- Today’s priority
- Three good moments or gratitude entries
- Motivational reminder
- Me Time
- Automatic daily score

Daily score formula:

```text
completed tasks / total tasks × 100
```

If a day has no tasks, show `No score`, not `0%`.

Current daily frontend prototypes use localStorage and are not the final backend implementation.

---

## 11. Monthly Overview Concept

The Monthly Overview should aggregate days by actual date, not by weeks.

Required daily table:

```text
Date | Completed | Unfinished | Total | Score
```

Required monthly statistics:

- Total tasks
- Completed tasks
- Unfinished tasks
- Active days
- Empty days
- Monthly score
- Habit progress

Monthly score formula:

```text
total completed tasks / total scheduled tasks × 100
```

Do not average daily percentages because days with different task counts should not have equal weight.

A frontend `MonthlyOverviewPage.tsx` prototype exists, but the real data model is not yet approved or connected.

---

## 12. Final Planning Model Under Discussion

Current preferred model:

```text
Year Goal
→ Monthly Goal
→ Monthly Step with Schedule
→ Daily Task Occurrence
→ Daily Completion
→ Calendar Progress
→ Monthly Overview
```

Monthly step schedule modes under consideration:

```text
One-time date
Every day
Specific weekdays
Unscheduled
```

The Week planning page is not part of the current approved flow.

### Recommended behavior

- Repeating steps begin from their creation date, not retroactively from the first day of the month.
- Deleting a monthly recurring step should stop future occurrences.
- Completed historical daily occurrences should remain for accurate monthly history.

---

## 13. Proposed Backend for Month and Day

Existing year and month tables should be preserved.

Potential new entities:

```text
monthly_priorities
monthly_step_schedules
daily_entries
daily_tasks
```

### Daily task occurrence rule

Do not create every recurring task for the whole month immediately.

Preferred strategy:

```text
Schedule definition
+ generate missing daily occurrence when a day is opened or queried
```

Common term:

```text
Lazy Materialization
```

This avoids unnecessary rows while preserving accurate completion history.

---

## 14. Routing Direction

Target routes:

```text
/login
/home
/year
/month
/calendar
/day
/month-overview
/notifications
/moments
/try-list
/settings
```

Migration rules:

- Remove Week from active navigation and routing.
- Merge Vision Board into Year.
- Redirect `/vision-board` to `/year` after the merge is approved and tested.
- Add a real `/notifications` route before keeping Notifications visible in Home.
- Keep `/home` outside `MainLayout` while Home owns a dedicated sidebar.

---

## 15. Immediate Next Steps

Do not start a new backend migration yet.

Recommended next sequence:

1. Finish Home frontend corrections:
   - Continue button
   - Notifications page
   - Move reminders to Notifications
   - Remove duplicate Year and Vision Board navigation

2. Test the latest Year Vision Board frontend:
   - Existing image loading
   - Upload
   - Drag and resize
   - Delete
   - Add image to a new goal
   - Add multiple images to one goal
   - Focus by goal
   - Future Message locking and date behavior
   - Mobile drawer

3. Approve the Year Vision design and interaction.

4. Design the backend for:
   - `vision_goals`
   - goal relationship on images
   - `future_messages`
   - notification on unlock
   - RLS policies

5. Only after Year is stable, return to Month, Calendar, Day, and Monthly Overview backend design.

---

## 16. Known Risks and Checks

- Do not keep both `HomePage.jsx` and `HomePage.tsx`.
- The Home design currently uses temporary external images; replace them with local assets after approval.
- A missing `/notifications` route currently causes the wildcard redirect to `/login`.
- The Year Vision frontend stores goals and messages locally, so changing browser or clearing storage loses them.
- The image-goal relationship is not yet stored in Supabase.
- The route merge between `/vision-board` and `/year` is not complete.
- Test signup and login redirects separately after every route change.
- Long generated files should be provided as downloadable files to avoid copy corruption.

---

## 17. Scope Guardrails

Do not add these without explicit approval:

- Week planning page
- Extra Year sections such as Memories, Places, Dreams, Experiences, or Important Dates
- Full tasks, goals, calendars, or memories on Home
- Notification spam
- A separate Annual Goals page
- Duplicate Vision Board and Year experiences
- New dependencies without explanation

The Year Vision page is specifically for:

```text
Long-term annual vision
Goals represented visually
Future Messages
```

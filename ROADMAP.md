# Roadmap

This document outlines the development phases for Afterthought, with timelines, features, and success metrics.

## Development Philosophy

- **Ship fast, iterate faster**: Get MVP in users' hands quickly
- **User-driven features**: Build what users actually need
- **Quality over quantity**: Each feature should be polished
- **Local-first always**: Never compromise on privacy

---

## MVP - Weeks 1-6

**Goal**: Prove core value proposition with minimal viable features

**Target Launch Date**: 6 weeks from start

### Features

| Priority | Feature | Acceptance Criteria | Effort | Status |
|----------|---------|---------------------|--------|--------|
| **P0** | Tauri App Shell | Window management, system tray, auto-updater | 3 days | ⬜ |
| **P0** | SQLite Database | Schema, migrations, connection pooling | 2 days | ⬜ |
| **P0** | Settings UI | User enters OpenAI API key (encrypted storage) | 2 days | ⬜ |
| **P0** | Screenshot Folder Watcher | Detect new files in ~/Screenshots within 2s | 3 days | ⬜ |
| **P0** | File Management | Copy/move screenshots to app folder, read metadata | 2 days | ⬜ |
| **P0** | OpenAI Integration | Call GPT-4o Vision API with screenshot | 3 days | ⬜ |
| **P0** | Text Extraction & OCR | Extract text with >90% accuracy | 2 days | ⬜ |
| **P0** | Basic Categorization | 5 categories: Work, Personal, Reference, Idea, Other | 2 days | ⬜ |
| **P0** | Task Detection | Parse AI response for actionable items | 3 days | ⬜ |
| **P0** | Timeline View | Grid view of screenshots, sorted by date | 4 days | ⬜ |
| **P0** | Task List UI | View pending/completed tasks, mark as done | 3 days | ⬜ |
| **P0** | Basic Search (FTS5) | Full-text search by extracted content | 2 days | ⬜ |
| **P0** | Notifications | OS notifications for reminders | 2 days | ⬜ |
| **P0** | Error Handling | Graceful failures, retry logic, user feedback | 2 days | ⬜ |
| **P1** | Screenshot Detail View | Click to see full image, extracted text, tasks | 2 days | ⬜ |
| **P1** | Manual Task Creation | Add tasks not linked to screenshots | 1 day | ⬜ |
| **P1** | Archive/Delete | Archive old screenshots, delete unwanted ones | 1 day | ⬜ |
| **P1** | Filters & Sorting | Filter by category, date range, status | 2 days | ⬜ |

**Total Estimated Effort**: ~40 days (6 weeks assuming some parallelization)

### Week-by-Week Breakdown

#### Week 1: Foundation
- **Days 1-2**: Project setup (Tauri + React, Vite config, TailwindCSS)
- **Days 3-4**: SQLite schema, migrations, basic CRUD
- **Days 5-7**: Screenshot file watcher (macOS FSEvents)

**Deliverable**: App detects new screenshots and stores metadata in DB

#### Week 2: AI Integration
- **Days 8-10**: OpenAI API client (Vision + Embeddings)
- **Days 11-12**: Task extraction logic from AI response
- **Days 13-14**: Error handling, retry logic, queue system

**Deliverable**: Screenshots automatically processed by AI

#### Week 3: Core UI
- **Days 15-18**: Timeline view (grid, virtual scrolling)
- **Days 19-21**: Task list component (create, edit, mark done)

**Deliverable**: Users can view screenshots and manage tasks

#### Week 4: Search & Details
- **Days 22-24**: Full-text search (FTS5 integration)
- **Days 25-26**: Screenshot detail view
- **Days 27-28**: Filters (category, date range)

**Deliverable**: Users can search and filter screenshots

#### Week 5: Polish & Settings
- **Days 29-31**: Settings page (API key, watched folders)
- **Days 32-33**: Notifications system
- **Days 34-35**: Error states, loading indicators

**Deliverable**: Complete MVP ready for testing

#### Week 6: Testing & Fixes
- **Days 36-38**: Manual testing, bug fixes
- **Days 39-40**: Beta tester feedback, polish
- **Days 41-42**: Build installers, prepare for launch

**Deliverable**: Stable MVP ready for public beta

### Success Metrics

| Metric | Target | How to Measure |
|--------|--------|----------------|
| **Beta Users** | 20 active users | Manual tracking |
| **Screenshots Processed** | 10+ per user per day | Database query |
| **Task Detection Accuracy** | 70%+ | User feedback (thumbs up/down) |
| **Processing Time** | <10s per screenshot | Server logs |
| **Critical Bugs** | 0 | Bug tracker |
| **User Retention** | 60%+ after 1 week | Analytics |

### MVP Scope Cuts

**Not in MVP** (move to Phase 2):
- Windows support (macOS only for MVP)
- Semantic search (full-text only for MVP)
- Smart tagging (manual tags only)
- Dark mode (light mode only)
- Export functionality
- Multi-folder watching (single folder only)

---

## Phase 2 - Weeks 7-12

**Goal**: Cross-platform support, enhanced intelligence, polish

**Target Launch Date**: 12 weeks from start

### Features

| Priority | Feature | Description | Effort | Status |
|----------|---------|-------------|--------|--------|
| **P0** | Windows Support | Full compatibility, folder watching, installer | 2 weeks | ⬜ |
| **P0** | Vector Search (sqlite-vss) | Semantic search: "find invoices from March" | 1 week | ⬜ |
| **P0** | Embeddings Storage | Generate & store embeddings for all text | 3 days | ⬜ |
| **P0** | Smart Tagging | AI suggests tags, users can create custom tags | 4 days | ⬜ |
| **P1** | Deadline Prediction | Parse relative dates ("next Friday", "EOW") | 3 days | ⬜ |
| **P1** | Improved AI Prompts | Better task extraction, more accurate categorization | 1 week | ⬜ |
| **P1** | Batch Processing | Select multiple screenshots, re-process with new prompt | 2 days | ⬜ |
| **P1** | Export Functionality | Export screenshots/tasks to PDF, CSV, Markdown | 4 days | ⬜ |
| **P1** | Bulk Actions | Archive/delete multiple, bulk tag editing | 2 days | ⬜ |
| **P1** | Enhanced Reminders | Snooze, recurring reminders, urgency levels | 3 days | ⬜ |
| **P1** | Dark Mode | Full dark theme | 2 days | ⬜ |
| **P1** | Keyboard Shortcuts | Power-user shortcuts (Cmd+F search, etc.) | 2 days | ⬜ |
| **P2** | Statistics Dashboard | Total screenshots, tasks completed, categories breakdown | 3 days | ⬜ |
| **P2** | Custom Watch Folders | Add multiple folders to watch beyond default | 2 days | ⬜ |

**Total Estimated Effort**: ~30 days (6 weeks)

### Week-by-Week Breakdown

#### Week 7-8: Windows Port
- Port Tauri app to Windows
- Test file watching (ReadDirectoryChangesW)
- Create Windows installer (.msi)
- Test on Windows 10 & 11

#### Week 9: Semantic Search
- Integrate sqlite-vss
- Generate embeddings for existing screenshots
- Build semantic search UI
- Hybrid search (FTS + vector)

#### Week 10: Intelligence Improvements
- Improve AI prompts (better task detection)
- Smart tagging system
- Deadline prediction (natural language → date)
- Batch re-processing

#### Week 11: Power Features
- Export functionality (PDF, CSV, Markdown)
- Bulk actions (multi-select)
- Enhanced reminders (snooze, recurring)
- Dark mode

#### Week 12: Polish & Release
- Keyboard shortcuts
- Statistics dashboard
- Bug fixes
- Performance optimization
- Public launch

### Success Metrics

| Metric | Target |
|--------|--------|
| **Active Users** | 200+ |
| **Windows Adoption** | 40% of users |
| **Semantic Search Usage** | 30% of searches |
| **Task Accuracy** | 80%+ |
| **Search Latency** | <5s |
| **Crash Rate** | <0.1% |

---

## Phase 3 - Months 4-6

**Goal**: Advanced features, integrations, ecosystem growth

### Categories

#### Advanced AI
- Custom prompt templates
- AI model selection (GPT-4o vs GPT-4o-mini)
- Confidence scores for detected tasks
- Smart collections (auto-grouped by project)
- Duplicate screenshot detection
- AI feedback loop (learn from corrections)

**Effort**: 3 weeks

#### Integrations
- Todoist export
- Notion database sync
- Asana integration
- Calendar sync (iCal export)
- Zapier webhook support
- CLI tool for automation

**Effort**: 2 weeks

#### Power Features
- Saved searches & smart filters
- Custom categories (user-defined)
- Screenshot annotations (draw, highlight)
- Global hotkey for instant capture
- Linked notes (Markdown editor per screenshot)
- Screenshot comparison view

**Effort**: 3 weeks

#### Data Management
- Import from other apps
- Full archive export (JSON, SQL)
- Automated backups
- Database encryption (SQLCipher)
- Data retention policies

**Effort**: 1 week

#### Performance
- Handle 10,000+ screenshots
- Lazy loading optimization
- Background processing improvements
- Memory usage reduction (<200MB)
- Startup time optimization (<1s)

**Effort**: 1 week

#### Polish
- Comprehensive onboarding tutorial
- In-app tips & tooltips
- Context-sensitive help
- Video tutorials
- Full documentation site

**Effort**: 1 week

**Total Phase 3 Effort**: ~11 weeks

### Success Metrics

| Metric | Target |
|--------|--------|
| **Active Users** | 1,000+ |
| **Paid Conversions** | 10% (if paid tier exists) |
| **Task Accuracy** | 85%+ |
| **User Satisfaction** | 4.5/5 stars |
| **Monthly Retention** | 70%+ |

---

## Phase 4+ - Future

### Optional Cloud Features
- **End-to-end encrypted sync** (separate paid service)
- Multi-device coordination (conflict resolution)
- Self-hostable sync server
- Team workspaces (shared collections)

### Local LLM Support
- Ollama integration (offline mode)
- LLaVA for vision (local, privacy-first)
- Model management UI
- Fallback: OpenAI for complex, local for simple

### Plugin System
- WASM-based plugins
- Custom AI processing pipelines
- Third-party integrations
- Community plugin marketplace

### Platform Expansion
- Linux support (Ubuntu, Fedora, Arch)
- Browser extension (capture web screenshots)
- Mobile companion app (view-only, iOS/Android)

### Enterprise Features
- Self-hosted deployment
- SSO integration (SAML, OKTA)
- Audit logs & compliance
- Custom data retention policies
- API access for custom integrations
- Team analytics dashboard

---

## Launch Strategy

### Pre-Launch (2 weeks before MVP)

- [ ] Create landing page (afterthought.app)
- [ ] Set up email collection (waitlist)
- [ ] Post on Twitter: "Building in public" thread
- [ ] Submit to BetaList
- [ ] Reach out to 20 potential beta testers
- [ ] Create demo video (30 seconds)
- [ ] Prepare Product Hunt assets (logo, screenshots, tagline)

### Launch Day

- [ ] Post on Product Hunt (aim for top 5)
- [ ] Submit to Hacker News Show HN
- [ ] Post on Reddit (r/SideProject, r/productivity, r/macapps)
- [ ] Twitter launch thread with demo GIF
- [ ] Email beta waitlist
- [ ] Post in Indie Hackers
- [ ] Notify personal network

### Week 1 Post-Launch

- [ ] Daily monitoring: GitHub issues, email, social
- [ ] Ship hotfixes within 24 hours
- [ ] Respond to all feedback within 6 hours
- [ ] Collect user testimonials
- [ ] A/B test landing page
- [ ] Write "Launch retrospective" blog post

### Week 2-4 Post-Launch

- [ ] Blog post: "How we built Afterthought"
- [ ] Guest post on Indie Hackers
- [ ] Podcast appearances (if invited)
- [ ] Implement top 3 feature requests
- [ ] Plan Phase 2 based on feedback

---

## Decision Framework

### When to Build a Feature

Ask these questions:

1. **User demand**: Did >3 users request it?
2. **Core value**: Does it align with "screenshot → task → done"?
3. **Effort vs impact**: Can we ship it in <1 week?
4. **Privacy**: Can we do it locally (no cloud)?
5. **Competition**: Do competitors have it?

If **4+ answers are YES**, build it.

### When to Cut a Feature

Cut if:
- No users asked for it in 3 months
- >2 weeks to implement
- Requires cloud infrastructure
- Compromises local-first principles
- <5% of users would use it

---

## Success Criteria

### MVP Success (Week 6)
- ✅ 20+ active beta users
- ✅ 70%+ task detection accuracy
- ✅ 0 critical bugs
- ✅ Users processing 10+ screenshots/day

### Phase 2 Success (Week 12)
- ✅ 200+ active users
- ✅ Windows + macOS both stable
- ✅ 80%+ task detection accuracy
- ✅ 4.0+ star rating (reviews)

### Long-term Success (6 months)
- ✅ 1,000+ active users
- ✅ 70%+ monthly retention
- ✅ Sustainable unit economics (if paid)
- ✅ Active community (Discord, GitHub)

---

## Risk Mitigation

### What if users don't convert?
- **Mitigation**: Free tier is fully functional, focus on growth first
- **Backup plan**: Open source the project, monetize via consulting

### What if OpenAI raises prices?
- **Mitigation**: Support multiple providers (Claude, Gemini, local LLMs)
- **Backup plan**: Let users choose provider and absorb costs

### What if a competitor launches?
- **Mitigation**: Local-first is our moat, privacy is differentiator
- **Backup plan**: Double down on unique features (local LLM, plugins)

### What if development takes longer?
- **Mitigation**: Cut scope aggressively, ship smaller MVP
- **Backup plan**: Ship macOS-only, delay Windows to Phase 2

---

## Version History

| Version | Release Date | Highlights |
|---------|--------------|------------|
| **0.1.0** | Week 6 | MVP - macOS only, basic features |
| **0.2.0** | Week 8 | Windows support |
| **0.3.0** | Week 10 | Semantic search |
| **0.4.0** | Week 12 | Dark mode, export, polish |
| **1.0.0** | Month 6 | Stable release, all Phase 3 features |

---

## Contact & Feedback

- **Roadmap Issues**: [GitHub Issues](https://github.com/yourusername/afterthought/issues)
- **Feature Requests**: [GitHub Discussions](https://github.com/yourusername/afterthought/discussions)
- **Email**: hello@afterthought.app

---

**Last Updated**: 2025-01-10

**Note**: This roadmap is a living document and will be updated based on user feedback and development progress.

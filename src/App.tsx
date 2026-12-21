import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Activity, ArrowUpRight, CalendarDays, Check, CheckCheck,
  ChevronLeft, ChevronRight, Circle, Command, LayoutDashboard,
  ListTodo, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Plus, Search,
  Settings2, Sparkles, Target, TrendingUp, X,
} from 'lucide-react'
import {
  addDays, addMonths, addWeeks, eachDayOfInterval, endOfMonth, endOfWeek,
  format, isSameMonth, isToday, isTomorrow, parseISO, startOfMonth,
  startOfWeek, subDays, subMonths, subWeeks,
} from 'date-fns'
import { supabase, isSupabaseConfigured } from './lib/supabase'
import type { Session } from '@supabase/supabase-js'
import type { Task, TaskGroup, TaskPriority, TaskStatus } from './types'

type View = 'overview' | 'tasks' | 'calendar' | 'stats' | 'settings'
type CalendarMode = 'month' | 'week' | 'day'

const navItems: { id: View; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'tasks', label: 'Tasks', icon: ListTodo },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'stats', label: 'Insights', icon: Activity },
]
const groupPalette = ['#8b7cf6', '#38bdf8', '#34d399', '#f59e0b', '#f472b6', '#a3a3a3']
const todayKey = () => format(new Date(), 'yyyy-MM-dd')
function ProgressWheel({ value, label, compact = false }: { value: number; label: string; compact?: boolean }) {
  const [displayValue, setDisplayValue] = useState(value)
  useEffect(() => {
    const startValue = displayValue
    const startTime = performance.now()
    const duration = 850
    let frame = 0
    const animate = (now: number) => {
      const progress = Math.min((now - startTime) / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplayValue(Math.round(startValue + (value - startValue) * eased))
      if (progress < 1) frame = requestAnimationFrame(animate)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <div className={compact ? 'progress-wheel progress-wheel-compact' : 'progress-wheel'} style={{ background: `conic-gradient(var(--wheel-color, #9a8cff) ${displayValue * 3.6}deg, #293342 0deg)` }}>
    <div className="progress-wheel-inner"><strong>{displayValue}%</strong><span>{label}</span></div>
  </div>
}

const dateLabel = (date: string | null) => {
  if (!date) return 'No due date'
  const parsed = parseISO(date)
  if (isToday(parsed)) return 'Today'
  if (isTomorrow(parsed)) return 'Tomorrow'
  return format(parsed, 'd MMM')
}

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [email, setEmail] = useState('')
  const [magicLinkSent, setMagicLinkSent] = useState(false)
  const [authError, setAuthError] = useState('')
  const [view, setView] = useState<View>('overview')
  const [groups, setGroups] = useState<TaskGroup[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [selectedGroup, setSelectedGroup] = useState('all')
  const [search, setSearch] = useState('')
  const [showComposer, setShowComposer] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newGroup, setNewGroup] = useState('')
  const [newPriority, setNewPriority] = useState<TaskPriority>('medium')
  const [newDueDate, setNewDueDate] = useState('')
  const [newGroupName, setNewGroupName] = useState('')
  const [showGroupCreator, setShowGroupCreator] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => window.localStorage.getItem('personalspace-sidebar-collapsed') === 'true')
  const [calendarMode, setCalendarMode] = useState<CalendarMode>(() => {
    const saved = window.localStorage.getItem('personalspace-calendar-mode')
    return saved === 'week' || saved === 'day' ? saved : 'month'
  })
  const [calendarDate, setCalendarDate] = useState(new Date())

  useEffect(() => { window.localStorage.setItem('personalspace-sidebar-collapsed', String(sidebarCollapsed)) }, [sidebarCollapsed])
  useEffect(() => { window.localStorage.setItem('personalspace-calendar-mode', calendarMode) }, [calendarMode])

  const loadWorkspace = useCallback(async (userId: string) => {
    if (!supabase) return
    const [groupResult, taskResult] = await Promise.all([
      supabase.from('task_groups').select('*').order('sort_order').order('created_at'),
      supabase.from('tasks').select('*').is('archived_at', null).order('created_at', { ascending: false }),
    ])
    if (groupResult.error) setNotice(groupResult.error.message)
    else setGroups((groupResult.data ?? []) as TaskGroup[])
    if (taskResult.error) setNotice(taskResult.error.message)
    else setTasks((taskResult.data ?? []) as Task[])
    void userId
  }, [])

  useEffect(() => {
    if (!supabase) { setAuthLoading(false); return }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (data.session?.user) void loadWorkspace(data.session.user.id)
      setAuthLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      if (nextSession?.user) window.setTimeout(() => void loadWorkspace(nextSession.user.id), 0)
      else { setGroups([]); setTasks([]) }
    })
    return () => listener.subscription.unsubscribe()
  }, [loadWorkspace])

  const activeTasks = useMemo(() => tasks.filter((task) => task.status !== 'done'), [tasks])
  const completedTasks = useMemo(() => tasks.filter((task) => task.status === 'done'), [tasks])
  const todayTasks = useMemo(() => activeTasks.filter((task) => task.due_date === todayKey()), [activeTasks])
  const overdueTasks = useMemo(() => activeTasks.filter((task) => task.due_date && task.due_date < todayKey()), [activeTasks])
  const visibleTasks = useMemo(() => tasks.filter((task) => {
    const groupMatch = selectedGroup === 'all' || task.group_id === selectedGroup
    const searchMatch = task.title.toLowerCase().includes(search.toLowerCase())
    return groupMatch && searchMatch && task.status !== 'done'
  }), [tasks, selectedGroup, search])

  async function handleSignIn(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !email.trim()) return
    setBusy(true); setAuthError('')
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: window.location.origin } })
    if (error) setAuthError(error.message)
    else setMagicLinkSent(true)
    setBusy(false)
  }
  async function signOut() {
    if (supabase) await supabase.auth.signOut()
  }
  async function addTask(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !session?.user || !newTitle.trim()) return
    setBusy(true)
    const { data, error } = await supabase.from('tasks').insert({
      user_id: session.user.id, title: newTitle.trim(), group_id: newGroup || null,
      priority: newPriority, due_date: newDueDate || null,
    }).select().single()
    if (error) setNotice(error.message)
    else {
      setTasks((current) => [data as Task, ...current])
      setNewTitle(''); setNewDueDate(''); setNewGroup(''); setNewPriority('medium')
      setShowComposer(false); setNotice('Task added')
    }
    setBusy(false)
  }
  async function toggleTask(task: Task) {
    if (!supabase) return
    const nextStatus: TaskStatus = task.status === 'done' ? 'todo' : 'done'
    const completedAt = nextStatus === 'done' ? new Date().toISOString() : null
    const { error } = await supabase.from('tasks').update({ status: nextStatus, completed_at: completedAt }).eq('id', task.id)
    if (error) setNotice(error.message)
    else setTasks((current) => current.map((item) => item.id === task.id ? { ...item, status: nextStatus, completed_at: completedAt } : item))
  }
  async function addGroup(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !session?.user || !newGroupName.trim()) return
    setBusy(true)
    const { data, error } = await supabase.from('task_groups').insert({
      user_id: session.user.id, name: newGroupName.trim(),
      color: groupPalette[groups.length % groupPalette.length], sort_order: groups.length,
    }).select().single()
    if (error) setNotice(error.message)
    else { setGroups((current) => [...current, data as TaskGroup]); setNewGroupName(''); setShowGroupCreator(false); setNotice('Group created') }
    setBusy(false)
  }

  if (authLoading) return <div className="screen-center"><div className="loader" /><span>Preparing your workspace</span></div>
  if (!isSupabaseConfigured || !supabase) return (
    <div className="auth-shell"><div className="auth-card"><div className="brand-mark"><Command size={22} /></div><p className="eyebrow">PERSONAL WORKSPACE</p><h1>Almost there.</h1><p className="muted">Add your Supabase project details to connect your dashboard.</p><div className="setup-steps"><p><span>01</span> Copy <code>.env.example</code> to <code>.env</code></p><p><span>02</span> Add your Supabase URL and publishable key</p><p><span>03</span> Restart the development server</p></div><p className="tiny muted">Your database is ready. This connects the app to your private workspace.</p></div></div>
  )
  if (!session) return (
    <div className="auth-shell"><div className="auth-card"><div className="brand-mark"><Command size={22} /></div><p className="eyebrow">PERSONAL WORKSPACE</p><h1>{magicLinkSent ? 'Check your inbox.' : 'Make space to focus.'}</h1><p className="muted">{magicLinkSent ? 'Your sign-in link is on its way. Open it on this device to continue.' : 'A calmer place to organise tasks, plan your time and see your progress.'}</p>{magicLinkSent ? <div className="success-note"><Check size={17} /> Sign-in link sent to {email}</div> : <form className="auth-form" onSubmit={handleSignIn}><label htmlFor="email">Email address</label><input id="email" type="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required />{authError && <p className="form-error">{authError}</p>}<button className="primary-button full-button" disabled={busy}>{busy ? 'Sending link…' : 'Continue with email'} <ArrowUpRight size={16} /></button></form>}<p className="tiny muted auth-foot">Secure sign-in powered by Supabase. No password needed.</p></div></div>
  )

  const firstName = session.user.email?.split('@')[0] ?? 'there'
  const completion = tasks.length ? Math.round((completedTasks.length / tasks.length) * 100) : 0
  const overdueTasks = activeTasks.filter((task) => task.due_date && task.due_date < todayKey())
  const groupProgress = groups.map((group) => {
    const groupTasks = tasks.filter((task) => task.group_id === group.id)
    const done = groupTasks.filter((task) => task.status === 'done').length
    return { ...group, total: groupTasks.length, percent: groupTasks.length ? Math.round(done / groupTasks.length * 100) : 0 }
  }).filter((group) => group.total > 0)
  const calendarStart = calendarMode === 'month'
    ? startOfWeek(startOfMonth(calendarDate), { weekStartsOn: 1 })
    : calendarMode === 'week' ? startOfWeek(calendarDate, { weekStartsOn: 1 }) : calendarDate
  const calendarEnd = calendarMode === 'month'
    ? endOfWeek(endOfMonth(calendarDate), { weekStartsOn: 1 })
    : calendarMode === 'week' ? endOfWeek(calendarDate, { weekStartsOn: 1 }) : calendarDate
  const calendarDays = eachDayOfInterval({ start: calendarStart, end: calendarEnd })
  const calendarHeading = calendarMode === 'month' ? format(calendarDate, 'MMMM yyyy')
    : calendarMode === 'week' ? `${format(calendarStart, 'd MMM')} – ${format(calendarEnd, 'd MMM yyyy')}`
    : format(calendarDate, 'EEEE, d MMMM yyyy')
  function moveCalendar(direction: number) {
    setCalendarDate((date) => calendarMode === 'month' ? (direction > 0 ? addMonths(date, 1) : subMonths(date, 1))
      : calendarMode === 'week' ? (direction > 0 ? addWeeks(date, 1) : subWeeks(date, 1))
      : (direction > 0 ? addDays(date, 1) : subDays(date, 1)))
  }
  function openComposer(date?: Date) {
    setNewDueDate(date ? format(date, 'yyyy-MM-dd') : '')
    setShowComposer(true)
  }
  function renderTask(task: Task) {
    const group = groups.find((item) => item.id === task.group_id)
    return <div className="task-row" key={task.id}>
      <button className={`task-check ${task.status === 'done' ? 'checked' : ''}`} onClick={() => void toggleTask(task)} aria-label={task.status === 'done' ? 'Reopen task' : 'Complete task'}>{task.status === 'done' ? <Check size={14} /> : <Circle size={17} />}</button>
      <div className="task-main"><span className={task.status === 'done' ? 'task-title is-done' : 'task-title'}>{task.title}</span><div className="task-meta">{group && <span className="group-tag"><i style={{ background: group.color }} />{group.name}</span>}{task.due_date && <span className={task.due_date < todayKey() && task.status !== 'done' ? 'due overdue' : 'due'}><CalendarDays size={12} />{dateLabel(task.due_date)}</span>}</div></div>
      <span className={`priority priority-${task.priority}`}>{task.priority}</span>
    </div>
  }
  function renderCalendarTask(task: Task) {
    const group = groups.find((item) => item.id === task.group_id)
    return <button className={`calendar-task ${task.status === 'done' ? 'calendar-task-done' : ''}`} key={task.id} onClick={() => void toggleTask(task)} title={`${task.title} · Click to ${task.status === 'done' ? 'reopen' : 'complete'}`}>
      <i style={{ background: group?.color ?? '#8b7cf6' }} /><span>{task.title}</span>{task.status === 'done' && <Check size={11} />}
    </button>
  }
  const tasksForDay = (day: Date) => tasks.filter((task) => task.due_date === format(day, 'yyyy-MM-dd'))

  return <div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
    <aside className={`sidebar ${mobileNavOpen ? 'sidebar-open' : ''}`}>
      <div className="sidebar-brand"><div className="brand-mark small"><Command size={18} /></div><span className="brand-name">personal<span className="brand-light">space</span></span><button className="icon-button mobile-close" onClick={() => setMobileNavOpen(false)} aria-label="Close navigation"><X size={18} /></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav className="main-nav">{navItems.map((item) => { const Icon = item.icon; return <button key={item.id} title={sidebarCollapsed ? item.label : undefined} className={view === item.id ? 'nav-link active' : 'nav-link'} onClick={() => { setView(item.id); setMobileNavOpen(false) }}><Icon size={17} /><span className="nav-label">{item.label}</span>{item.id === 'tasks' && <span className="nav-count">{activeTasks.length}</span>}</button> })}</nav>
      <div className="sidebar-bottom">
        <button title={sidebarCollapsed ? 'Settings' : undefined} className={view === 'settings' ? 'nav-link active' : 'nav-link'} onClick={() => setView('settings')}><Settings2 size={17} /><span className="nav-label">Settings</span></button>
        <div className="profile-chip"><div className="avatar">{firstName.slice(0, 1).toUpperCase()}</div><div className="profile-copy"><strong>{firstName}</strong><span>Personal account</span></div><button className="subtle-icon signout-button" onClick={() => void signOut()} aria-label="Sign out" title="Sign out"><LogOut size={15} /></button></div>
      </div>
    </aside>
    {mobileNavOpen && <button className="mobile-scrim" onClick={() => setMobileNavOpen(false)} aria-label="Close navigation overlay" />}
    <main className="main-area">
      <header className="topbar">
        <div className="breadcrumbs"><button className="icon-button mobile-menu" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation"><Menu size={19} /></button><button className="icon-button desktop-sidebar-toggle" onClick={() => setSidebarCollapsed((value) => !value)} aria-label={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'} title={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}>{sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</button><span>Workspace</span><span className="crumb-separator">/</span><strong>{navItems.find((item) => item.id === view)?.label ?? 'Settings'}</strong></div>
        <div className="topbar-actions"><span className="today-label">{format(new Date(), 'EEEE, d MMMM')}</span><button className="avatar top-avatar" onClick={() => setView('settings')} aria-label="Open account settings">{firstName.slice(0, 1).toUpperCase()}</button></div>
      </header>
      <div className="page-content">
        {view === 'overview' && <>
          <div className="page-heading overview-page-heading"><div><h1>Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}, {firstName}.</h1></div><button className="primary-button" onClick={() => openComposer()}><Plus size={17} />New task</button></div>
          <div className="stats-grid"><div className="stat-card"><div className="stat-top"><span>Open tasks</span><ListTodo size={17} /></div><strong>{activeTasks.length}</strong><small>Across all your groups</small></div><div className="stat-card"><div className="stat-top"><span>Due today</span><CalendarDays size={17} /></div><strong>{todayTasks.length}</strong><small>Tasks scheduled for today</small></div><div className="stat-card"><div className="stat-top"><span>Completed</span><CheckCheck size={17} /></div><strong>{completedTasks.length}</strong><small>Tasks finished so far</small></div><div className="stat-card overdue-stat-card"><div className="stat-top"><span>Overdue</span><CalendarDays size={17} /></div><strong>{overdueTasks.length}</strong><small>{overdueTasks.length ? 'Need your attention' : 'All caught up'}</small></div></div>
          <div className="overview-grid"><section className="panel task-panel"><div className="panel-heading"><div><h2>Today's focus</h2><p className="muted">The tasks with a deadline today</p></div><button className="text-button" onClick={() => setView('tasks')}>View all <ArrowUpRight size={14} /></button></div>{todayTasks.length ? todayTasks.map(renderTask) : <div className="empty-state"><div className="empty-icon"><Sparkles size={19} /></div><strong>Nothing due today</strong><span>Enjoy the breathing room or add a task when you're ready.</span></div>}</section>
          <section className="panel progress-panel"><div className="panel-heading"><div><h2>Progress</h2><p className="muted">Every completed task moves the wheel.</p></div><TrendingUp size={17} className="panel-icon" /></div><div className="overall-wheel-wrap"><ProgressWheel value={completion} label="complete" /></div><div className="progress-legend"><span><i className="legend-purple" />Completed <b>{completedTasks.length}</b></span><span><i className="legend-grey" />Remaining <b>{activeTasks.length}</b></span></div>{groupProgress.length > 0 && <div className="group-progress-grid"><div className="group-progress-heading">BY GROUP</div>{groupProgress.map((group) => <div className="group-progress-item" key={group.id} style={{ '--wheel-color': group.color } as React.CSSProperties}><ProgressWheel value={group.percent} label={group.name} compact /><span>{group.total} {group.total === 1 ? 'task' : 'tasks'}</span></div>)}</div>}</section></div>
          {overdueTasks.length > 0 && <section className="panel overdue-panel"><div className="panel-heading"><div><h2>Overdue</h2><p className="muted">These tasks are past their due date.</p></div><span className="overdue-count">{overdueTasks.length}</span></div>{overdueTasks.slice(0, 5).map(renderTask)}{overdueTasks.length > 5 && <button className="text-button" onClick={() => { setSelectedGroup('all'); setView('tasks') }}>View all overdue <ArrowUpRight size={14} /></button>}</section>}<section className="panel recent-panel"><div className="panel-heading"><div><h2>Recently added</h2><p className="muted">Your latest tasks</p></div><button className="text-button" onClick={() => setView('tasks')}>All tasks <ArrowUpRight size={14} /></button></div>{tasks.slice(0, 4).length ? tasks.slice(0, 4).map(renderTask) : <div className="empty-inline">No tasks yet. Add your first one to get started.</div>}</section>
        </>}
        {view === 'tasks' && <>
          <div className="page-heading"><div><p className="eyebrow">STAY ON TRACK</p><h1>Your tasks</h1><p className="muted">Keep the important things moving.</p></div><button className="primary-button" onClick={() => openComposer()}><Plus size={17} />New task</button></div>
          <section className="task-groups-panel panel"><div className="groups-panel-heading"><div><h2>Task groups</h2><p className="muted">Organise tasks into the areas that matter to you.</p></div><button className="secondary-button" onClick={() => setShowGroupCreator((value) => !value)}><Plus size={15} />New group</button></div>
            <div className="group-filter-list"><button className={selectedGroup === 'all' ? 'group-filter active' : 'group-filter'} onClick={() => setSelectedGroup('all')}><span className="group-dot all-dot" />All tasks <b>{tasks.length}</b></button>{groups.map((group) => <button key={group.id} className={selectedGroup === group.id ? 'group-filter active' : 'group-filter'} onClick={() => setSelectedGroup(group.id)}><span className="group-dot" style={{ background: group.color }} />{group.name}<b>{tasks.filter((task) => task.group_id === group.id).length}</b></button>)}</div>
            {showGroupCreator && <form className="inline-form group-create-form" onSubmit={(event) => void addGroup(event)}><input value={newGroupName} onChange={(event) => setNewGroupName(event.target.value)} placeholder="Name your new group…" maxLength={60} autoFocus /><button className="primary-button" disabled={busy || !newGroupName.trim()}><Plus size={15} />Create group</button></form>}
          </section>
          <div className="toolbar"><div className="search-box"><Search size={16} /><input placeholder="Search tasks..." value={search} onChange={(event) => setSearch(event.target.value)} /></div><button className="filter-button" onClick={() => { setSelectedGroup('all'); setSearch('') }}>Clear filters <X size={13} /></button></div>
          <section className="panel all-tasks-panel"><div className="panel-heading"><div><h2>{selectedGroup === 'all' ? 'All open tasks' : groups.find((group) => group.id === selectedGroup)?.name ?? 'Group tasks'}</h2><p className="muted">{visibleTasks.length} tasks shown</p></div></div>{visibleTasks.length ? visibleTasks.map(renderTask) : <div className="empty-state"><div className="empty-icon"><ListTodo size={19} /></div><strong>No tasks found</strong><span>Try another search or add a new task.</span></div>}</section>
          {completedTasks.filter((task) => selectedGroup === 'all' || task.group_id === selectedGroup).length > 0 && <section className="panel completed-panel"><div className="panel-heading"><div><h2>Completed</h2><p className="muted">Finished tasks in this view</p></div></div>{completedTasks.filter((task) => selectedGroup === 'all' || task.group_id === selectedGroup).slice(0, 8).map(renderTask)}</section>}
        </>}
        {view === 'calendar' && <>
          <div className="page-heading calendar-page-heading"><div><p className="eyebrow">PLAN AHEAD</p><h1>Calendar</h1><p className="muted">See your tasks in the context of your days.</p></div><button className="primary-button" onClick={() => openComposer(calendarDate)}><Plus size={17} />New task</button></div>
          <section className="calendar-panel panel">
            <div className="calendar-toolbar"><div className="calendar-date-controls"><button className="icon-button" onClick={() => moveCalendar(-1)} aria-label="Previous period"><ChevronLeft size={19} /></button><button className="calendar-heading-button" onClick={() => setCalendarDate(new Date())}>{calendarHeading}</button><button className="icon-button" onClick={() => moveCalendar(1)} aria-label="Next period"><ChevronRight size={19} /></button><button className="today-button" onClick={() => setCalendarDate(new Date())}>Today</button></div><div className="calendar-view-switch">{(['month', 'week', 'day'] as CalendarMode[]).map((mode) => <button key={mode} className={calendarMode === mode ? 'selected' : ''} onClick={() => setCalendarMode(mode)}>{mode[0].toUpperCase() + mode.slice(1)}</button>)}</div></div>
            {calendarMode !== 'day' ? <div className={`calendar-grid calendar-${calendarMode}`}><div className="calendar-weekdays">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <span key={day}>{day}</span>)}</div><div className="calendar-days">{calendarDays.map((day) => <div key={day.toISOString()} className={`calendar-cell ${calendarMode === 'month' && !isSameMonth(day, calendarDate) ? 'outside-month' : ''} ${isToday(day) ? 'is-today' : ''} `}><button className="calendar-day-number" onClick={() => { setCalendarDate(day); setCalendarMode('day') }}>{format(day, 'd')}</button><div className="calendar-cell-tasks">{tasksForDay(day).slice(0, calendarMode === 'month' ? 3 : 8).map(renderCalendarTask)}{tasksForDay(day).length > (calendarMode === 'month' ? 3 : 8) && <span className="more-events">+{tasksForDay(day).length - (calendarMode === 'month' ? 3 : 8)} more</span>}</div><button className="calendar-add" onClick={() => openComposer(day)} aria-label={`Add task on ${format(day, 'd MMMM')}`}><Plus size={13} /></button></div>)}</div></div> : <div className="calendar-day-view"><div className="day-view-date"><span>{format(calendarDate, 'EEEE')}</span><strong>{format(calendarDate, 'd')}</strong><small>{format(calendarDate, 'MMMM yyyy')}</small></div><div className="day-view-tasks">{tasksForDay(calendarDate).length ? tasksForDay(calendarDate).map(renderTask) : <div className="empty-state"><div className="empty-icon"><CalendarDays size={19} /></div><strong>No tasks scheduled</strong><span>There is nothing due on this day yet.</span><button className="text-button" onClick={() => openComposer(calendarDate)}><Plus size={14} />Add a task</button></div>}</div></div>}
            <div className="calendar-legend"><span><i className="legend-purple" />Task</span><span>Click a task to mark it complete or reopen it.</span></div>
          </section>
        </>}
        {view === 'stats' && <>
          <div className="page-heading"><div><p className="eyebrow">SEE YOUR MOMENTUM</p><h1>Insights</h1><p className="muted">A snapshot of your activity in this workspace.</p></div></div>
          <div className="stats-grid"><div className="stat-card"><div className="stat-top"><span>Total tasks</span><ListTodo size={17} /></div><strong>{tasks.length}</strong><small>Including completed</small></div><div className="stat-card"><div className="stat-top"><span>Completed</span><CheckCheck size={17} /></div><strong>{completedTasks.length}</strong><small>Nice work</small></div><div className="stat-card"><div className="stat-top"><span>In progress</span><Activity size={17} /></div><strong>{tasks.filter((task) => task.status === 'in_progress').length}</strong><small>Currently underway</small></div><div className="stat-card"><div className="stat-top"><span>Overdue</span><CalendarDays size={17} /></div><strong>{overdueTasks.length}</strong><small>Could use a review</small></div></div>
          <section className="panel"><div className="panel-heading"><div><h2>By group</h2><p className="muted">Open tasks across your areas</p></div></div>{groups.length ? groups.map((group) => { const count = activeTasks.filter((task) => task.group_id === group.id).length; return <div className="group-stat" key={group.id}><div><i style={{ background: group.color }} /><span>{group.name}</span></div><b>{count}</b><div className="mini-bar"><span style={{ width: `${activeTasks.length ? count / activeTasks.length * 100 : 0}%`, background: group.color }} /></div></div> }) : <div className="empty-inline">Create groups in Tasks to organise your work.</div>}</section>
        </>}
        {view === 'settings' && <>
          <div className="page-heading"><div><p className="eyebrow">YOUR WORKSPACE</p><h1>Settings</h1><p className="muted">A few account and workspace details.</p></div></div>
          <section className="panel account-panel"><div className="panel-heading"><div><h2>Account</h2><p className="muted">Signed in to your personal workspace</p></div></div><div className="account-email">{session.user.email}</div><button className="secondary-button" onClick={() => void signOut()}><LogOut size={15} />Sign out</button></section>
          <section className="panel settings-panel"><div className="panel-heading"><div><h2>Calendar preference</h2><p className="muted">Choose the view that opens when you visit Calendar.</p></div></div><div className="calendar-view-switch settings-view-switch">{(['month', 'week', 'day'] as CalendarMode[]).map((mode) => <button key={mode} className={calendarMode === mode ? 'selected' : ''} onClick={() => setCalendarMode(mode)}>{mode[0].toUpperCase() + mode.slice(1)}</button>)}</div></section>
        </>}
      </div>
    </main>
    {showComposer && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowComposer(false) }}><form className="task-modal" onSubmit={(event) => void addTask(event)}><div className="modal-heading"><div><p className="eyebrow">QUICK CAPTURE</p><h2>New task</h2></div><button type="button" className="icon-button" onClick={() => setShowComposer(false)} aria-label="Close"><X size={19} /></button></div><label htmlFor="task-title">What needs doing?</label><input id="task-title" autoFocus value={newTitle} onChange={(event) => setNewTitle(event.target.value)} placeholder="Give your task a clear name" maxLength={200} required /><div className="form-row"><div><label htmlFor="task-group">Group</label><select id="task-group" value={newGroup} onChange={(event) => setNewGroup(event.target.value)}><option value="">No group</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></div><div><label htmlFor="task-priority">Priority</label><select id="task-priority" value={newPriority} onChange={(event) => setNewPriority(event.target.value as TaskPriority)}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></div></div><label htmlFor="task-date">Due date <span className="optional">(optional)</span></label><input id="task-date" type="date" value={newDueDate} onChange={(event) => setNewDueDate(event.target.value)} /><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowComposer(false)}>Cancel</button><button className="primary-button" disabled={busy || !newTitle.trim()}>{busy ? 'Saving…' : <><Plus size={16} />Create task</>}</button></div></form></div>}
    {notice && <button className="toast" onClick={() => setNotice('')}><Check size={15} />{notice}<X size={14} /></button>}
  </div>
}
export default App

import { useCallback, useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react'
import {
  Activity, ArrowUpRight, CalendarDays, Check, CheckCheck, Trash2,
  ChevronLeft, ChevronRight, Circle, Command, LayoutDashboard,
  ListTodo, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Plus, Clock,
  Settings2, Sparkles, TrendingUp, X, Pencil,
} from 'lucide-react'
import {
  addDays, addMonths, addWeeks, eachDayOfInterval, endOfMonth, endOfWeek,
  format, isSameMonth, isToday, isTomorrow, parseISO, startOfMonth,
  startOfWeek, subDays, subMonths, subWeeks,
} from 'date-fns'
import { supabase, isSupabaseConfigured } from './lib/supabase'
import type { Session } from '@supabase/supabase-js'
import type { Task, TaskGroup, TaskStatus } from './types'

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
  const [taskFilter, setTaskFilter] = useState<'all' | 'open' | 'today' | 'completed' | 'overdue'>('all')
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null)
  const [showComposer, setShowComposer] = useState(false)
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null)
  const [newTitle, setNewTitle] = useState('')
  const [newGroup, setNewGroup] = useState('')
  const [newDueDate, setNewDueDate] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [newStartTime, setNewStartTime] = useState('')
  const [newEndTime, setNewEndTime] = useState('')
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
  const aheadTasks = useMemo(() => activeTasks.filter((task) => task.due_date && task.due_date > todayKey() && task.due_date <= format(addDays(new Date(), 3), 'yyyy-MM-dd')), [activeTasks])
  const sortTasks = (items: Task[]) => [...items].sort((a, b) => {
    if (a.due_date && b.due_date && a.due_date !== b.due_date) return a.due_date.localeCompare(b.due_date)
    if (a.due_date && !b.due_date) return -1
    if (!a.due_date && b.due_date) return 1
    if (a.start_time && b.start_time) { const timeOrder = a.start_time.localeCompare(b.start_time); if (timeOrder) return timeOrder }
    if (a.start_time && !b.start_time) return -1
    if (!a.start_time && b.start_time) return 1
    return a.created_at.localeCompare(b.created_at)
  })
  const visibleTasks = useMemo(() => sortTasks(tasks.filter((task) => {
    const groupMatch = selectedGroup === 'all' || selectedGroup === 'all-tasks' || task.group_id === selectedGroup
    const filterMatch = taskFilter === 'all' || (taskFilter === 'open' && task.status !== 'done') || (taskFilter === 'completed' && task.status === 'done') || (taskFilter === 'today' && task.status !== 'done' && task.due_date === todayKey()) || (taskFilter === 'overdue' && task.status !== 'done' && !!task.due_date && task.due_date < todayKey())
    return groupMatch && filterMatch
  })), [tasks, selectedGroup, taskFilter])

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
      user_id: session.user.id, title: newTitle.trim(), description: newDescription.trim() || null, group_id: newGroup || null,
      priority: 'medium', due_date: newDueDate || null, start_time: newStartTime || null, end_time: newEndTime || null,
    }).select().single()
    if (error) setNotice(error.message)
    else {
      setTasks((current) => [data as Task, ...current])
      setNewTitle(''); setNewDescription(''); setNewDueDate(''); setNewStartTime(''); setNewEndTime(''); setNewGroup('')
      setShowComposer(false); setEditingTaskId(null); setNotice('Task added')
    }
    setBusy(false)
  }
  async function saveTask(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !editingTaskId || !newTitle.trim()) return
    setBusy(true)
    const updates = { title: newTitle.trim(), description: newDescription.trim() || null, group_id: newGroup || null, due_date: newDueDate || null, start_time: newStartTime || null, end_time: newEndTime || null }
    const { data, error } = await supabase.from('tasks').update(updates).eq('id', editingTaskId).select().single()
    if (error) setNotice(error.message)
    else {
      setTasks((current) => current.map((task) => task.id === editingTaskId ? data as Task : task))
      setShowComposer(false); setEditingTaskId(null); setExpandedTaskId(null); setNotice('Task updated')
    }
    setBusy(false)
  }
  async function toggleTask(task: Task) {
    if (!supabase) return
    const nextStatus: TaskStatus = task.status === 'done' ? 'todo' : 'done'
    const completedAt = nextStatus === 'done' ? new Date().toISOString() : null
    const { error } = await supabase.from('tasks').update({ status: nextStatus, completed_at: completedAt }).eq('id', task.id)
    if (error) setNotice(error.message)
    else {
      setTasks((current) => current.map((item) => item.id === task.id ? { ...item, status: nextStatus, completed_at: completedAt } : item))
      if (nextStatus === 'done') setNotice('Well done! Task completed ✨')
    }
  }
  async function deleteTask(task: Task) {
    if (!supabase) return
    const { error } = await supabase.from('tasks').delete().eq('id', task.id)
    if (error) setNotice(error.message)
    else { setTasks((current) => current.filter((item) => item.id !== task.id)); setExpandedTaskId(null); setNotice('Task deleted') }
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
  const groupProgress = groups.map((group) => {
    const groupTasks = tasks.filter((task) => task.group_id === group.id)
    const done = groupTasks.filter((task) => task.status === 'done').length
    const open = groupTasks.filter((task) => task.status !== 'done').length
    const overdue = groupTasks.filter((task) => task.status !== 'done' && task.due_date && task.due_date < todayKey()).length
    return { ...group, total: groupTasks.length, done, open, overdue, percent: groupTasks.length ? Math.round(done / groupTasks.length * 100) : 0 }
  })
  const allGroupProgress = { id: 'all-tasks', name: 'All', color: '#9a8cff', total: tasks.length, done: completedTasks.length, open: activeTasks.length, overdue: overdueTasks.length, percent: completion }
  const currentWeekStart = startOfWeek(new Date(), { weekStartsOn: 1 })
  const currentWeekEnd = endOfWeek(new Date(), { weekStartsOn: 1 })
  const previousWeekStart = subWeeks(currentWeekStart, 1)
  const previousWeekEnd = endOfWeek(previousWeekStart, { weekStartsOn: 1 })
  const completedThisWeek = completedTasks.filter((task) => task.completed_at && new Date(task.completed_at) >= currentWeekStart && new Date(task.completed_at) <= currentWeekEnd)
  const completedLastWeek = completedTasks.filter((task) => task.completed_at && new Date(task.completed_at) >= previousWeekStart && new Date(task.completed_at) <= previousWeekEnd)
  const createdThisWeek = tasks.filter((task) => new Date(task.created_at) >= currentWeekStart && new Date(task.created_at) <= currentWeekEnd)
  const createdLastWeek = tasks.filter((task) => new Date(task.created_at) >= previousWeekStart && new Date(task.created_at) <= previousWeekEnd)
  const completedTodayCount = completedTasks.filter((task) => task.completed_at && isToday(new Date(task.completed_at))).length
  const weekDays = eachDayOfInterval({ start: currentWeekStart, end: currentWeekEnd })
  const weeklyBars = weekDays.map((day) => ({ day, completed: completedTasks.filter((task) => task.completed_at && format(new Date(task.completed_at), 'yyyy-MM-dd') === format(day, 'yyyy-MM-dd')).length, created: tasks.filter((task) => format(new Date(task.created_at), 'yyyy-MM-dd') === format(day, 'yyyy-MM-dd')).length }))
  const bestDay = weeklyBars.reduce((best, item) => item.completed > best.completed ? item : best, { day: new Date(), completed: 0, created: 0 })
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
  function openComposer(date?: Date, groupId?: string | null) {
    setEditingTaskId(null)
    setNewDueDate(date ? format(date, 'yyyy-MM-dd') : taskFilter === 'today' ? todayKey() : '')
    setNewGroup(groupId ?? (view === 'tasks' && selectedGroup !== 'all' && selectedGroup !== 'all-tasks' ? selectedGroup : ''))
    setNewDescription(''); setNewStartTime(''); setNewEndTime(''); setNewTitle('')
    setShowComposer(true)
  }
  function openTaskEditor(task: Task) {
    setEditingTaskId(task.id)
    setNewTitle(task.title)
    setNewDescription(task.description ?? '')
    setNewGroup(task.group_id ?? '')
    setNewDueDate(task.due_date ?? '')
    setNewStartTime(task.start_time?.slice(0, 5) ?? '')
    setNewEndTime(task.end_time?.slice(0, 5) ?? '')
    setShowComposer(true)
  }
  function renderTask(task: Task, context = 'main') {
    const group = groups.find((item) => item.id === task.group_id)
    const expansionKey = `${context}:${task.id}`
    const expanded = expandedTaskId === expansionKey
    return <div className={`task-row task-row-expandable ${expanded ? 'task-row-expanded' : ''}`} key={`${context}-${task.id}`}>
      <button className={`task-check ${task.status === 'done' ? 'checked' : ''}`} onClick={() => void toggleTask(task)} aria-label={task.status === 'done' ? 'Reopen task' : 'Complete task'}>{task.status === 'done' ? <Check size={14} /> : <Circle size={17} />}</button>
      <button className="task-main task-expand-trigger" onClick={() => setExpandedTaskId(expanded ? null : expansionKey)} aria-expanded={expanded}><span className={task.status === 'done' ? 'task-title is-done' : 'task-title'}>{task.title}</span><div className="task-meta">{group && <span className="group-tag"><i style={{ background: group.color }} />{group.name}</span>}{task.due_date && <span className={task.due_date < todayKey() && task.status !== 'done' ? 'due overdue' : 'due'}><CalendarDays size={12} />{dateLabel(task.due_date)}</span>}{(task.start_time || task.end_time) && <span className="due"><Clock size={12} />{task.start_time?.slice(0,5) ?? ''}{task.end_time ? `–${task.end_time.slice(0,5)}` : ''}</span>}</div></button>
      <button className="task-delete-inline" onClick={() => void deleteTask(task)} aria-label={`Delete ${task.title}`} title="Delete task"><Trash2 size={14} /></button>
      {expanded && <div className="task-expanded-details">{task.description && <p>{task.description}</p>}{!task.description && <p className="muted">No additional details.</p>}<button className="secondary-button task-edit-button" onClick={() => openTaskEditor(task)}><Pencil size={13} />Edit task</button></div>}
    </div>
  }
  function renderCalendarTask(task: Task) {
    const group = groups.find((item) => item.id === task.group_id)
    return <button className={`calendar-task ${task.status === 'done' ? 'calendar-task-done' : ''}`} key={task.id} onClick={() => void toggleTask(task)} title={`${task.title} · Click to ${task.status === 'done' ? 'reopen' : 'complete'}`}>
      <i style={{ background: group?.color ?? '#8b7cf6' }} /><span>{task.title}</span>{task.start_time && <small className="calendar-task-time">{task.start_time.slice(0,5)}</small>}{task.status === 'done' && <Check size={11} />}
    </button>
  }
  const tasksForDay = (day: Date) => sortTasks(tasks.filter((task) => task.due_date === format(day, 'yyyy-MM-dd')))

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
          <div className="stats-grid"><button className="stat-card stat-card-button" onClick={() => { setSelectedGroup('all-tasks'); setTaskFilter('open'); setView('tasks') }}><div className="stat-top"><span>Open tasks</span><ListTodo size={17} /></div><strong>{activeTasks.length}</strong></button><button className="stat-card stat-card-button" onClick={() => { setSelectedGroup('all-tasks'); setTaskFilter('today'); setView('tasks') }}><div className="stat-top"><span>Due today</span><CalendarDays size={17} /></div><strong>{todayTasks.length}</strong></button><button className="stat-card stat-card-button" onClick={() => { setSelectedGroup('all-tasks'); setTaskFilter('completed'); setView('tasks') }}><div className="stat-top"><span>Completed</span><CheckCheck size={17} /></div><strong>{completedTasks.length}</strong></button><button className="stat-card stat-card-button overdue-stat-card" onClick={() => { setSelectedGroup('all-tasks'); setTaskFilter('overdue'); setView('tasks') }}><div className="stat-top"><span>Overdue</span><CalendarDays size={17} /></div><strong>{overdueTasks.length}</strong></button></div>
          <div className="overview-grid"><section className="panel task-panel"><div className="panel-heading"><div><h2>Today's focus</h2></div><button className="text-button" onClick={() => { setSelectedGroup('all-tasks'); setTaskFilter('all'); setView('tasks') }}>View all tasks <ArrowUpRight size={14} /></button></div>{sortTasks([...overdueTasks, ...todayTasks, ...aheadTasks]).length ? <>{overdueTasks.length > 0 && <div className="focus-section-label">OVERDUE</div>}{sortTasks(overdueTasks).map((task) => renderTask(task, 'focus-overdue'))}{todayTasks.length > 0 && <div className="focus-section-label">DUE TODAY</div>}{sortTasks(todayTasks).map((task) => renderTask(task, 'focus-today'))}{aheadTasks.length > 0 && <div className="focus-section-label">COMING UP</div>}{sortTasks(aheadTasks).map((task) => renderTask(task, 'focus-ahead'))}</> : <div className="empty-state"><div className="empty-icon"><Sparkles size={19} /></div><strong>Nothing due today</strong></div>}</section>
          <section className="progress-panel"><div className="panel-heading"><div><h2>Progress</h2></div><TrendingUp size={17} className="panel-icon" /></div><div className="overall-wheel-wrap"><ProgressWheel value={completion} label="complete" /></div></section></div>
          <section className="panel overdue-panel"><div className="panel-heading"><div><h2>Overdue</h2></div><span className="overdue-count">{overdueTasks.length}</span></div>{overdueTasks.length ? <>{overdueTasks.slice(0, 5).map((task) => renderTask(task, 'overdue-panel'))}{overdueTasks.length > 5 && <button className="text-button" onClick={() => { setSelectedGroup('all'); setView('tasks') }}>View all overdue <ArrowUpRight size={14} /></button>}</> : <div className="overdue-empty"><Check size={16} /><span>You're all caught up. Nothing overdue.</span></div>}</section>
        </>}
        {view === 'tasks' && <>
          <div className="page-heading tasks-page-heading"><div><h1>{selectedGroup === 'all' ? 'Tasks' : selectedGroup === 'all-tasks' ? 'All tasks' : groups.find((group) => group.id === selectedGroup)?.name ?? 'Tasks'}</h1></div>{selectedGroup !== 'all' && <button className="secondary-button" onClick={() => { if (taskFilter !== 'all') { setView('overview'); setSelectedGroup('all'); setTaskFilter('all') } else { setSelectedGroup('all') } }}><ChevronLeft size={15} />{taskFilter !== 'all' ? 'Overview' : 'All groups'}</button>}</div>
          {selectedGroup === 'all' ? <>
            <><section className="panel unassigned-panel"><div className="panel-heading"><h2>Unassigned</h2><button className="secondary-button" onClick={() => openComposer()}><Plus size={14} />New task</button></div>{tasks.some((task) => !task.group_id) ? tasks.filter((task) => !task.group_id).map((task) => renderTask(task)) : <div className="empty-inline">No unassigned tasks</div>}</section><div className="group-card-grid"><article className="group-card all-group-card" style={{ '--group-color': allGroupProgress.color } as CSSProperties}><button className="group-card-main" onClick={() => { setSelectedGroup('all-tasks'); setTaskFilter('all') }}><div className="group-card-top"><span className="group-card-dot" /><span className="group-card-open">Open all <ArrowUpRight size={13} /></span></div><h2>All</h2><div className="group-card-progress"><ProgressWheel value={allGroupProgress.percent} label="done" compact /><div className="group-card-numbers"><strong>{allGroupProgress.done}<small> / {allGroupProgress.total}</small></strong><span>tasks completed</span><span>{allGroupProgress.open} open{allGroupProgress.overdue ? ` · ${allGroupProgress.overdue} overdue` : ''}</span></div></div></button><div className="group-card-footer"><span>{allGroupProgress.percent}% complete</span><button className="group-add-task" onClick={() => openComposer()}><Plus size={14} />New task</button></div></article>{groupProgress.map((group) => <article className="group-card" key={group.id} style={{ '--group-color': group.color } as CSSProperties}>
              <button className="group-card-main" onClick={() => { setSelectedGroup(group.id); setTaskFilter('all') }}><div className="group-card-top"><span className="group-card-dot" /><span className="group-card-open">Open group <ArrowUpRight size={13} /></span></div><h2>{group.name}</h2><div className="group-card-progress"><ProgressWheel value={group.percent} label="done" compact /><div className="group-card-numbers"><strong>{group.done}<small> / {group.total}</small></strong><span>tasks completed</span><span>{group.open} open{group.overdue ? ` · ${group.overdue} overdue` : ''}</span></div></div></button>
              <div className="group-card-footer"><span>{group.total ? `${group.percent}% complete` : 'Ready for a fresh start'}</span><button className="group-add-task" onClick={() => openComposer(undefined, group.id)}><Plus size={14} />New task</button></div>
            </article>)}
            <button className="add-group-card" onClick={() => setShowGroupCreator(true)}><span className="add-group-icon"><Plus size={22} /></span><strong>Add a new group</strong><span>Create another area for your tasks</span></button></div></>
            {showGroupCreator && <form className="inline-form group-create-form group-create-panel" onSubmit={(event) => void addGroup(event)}><input value={newGroupName} onChange={(event) => setNewGroupName(event.target.value)} placeholder="Name your new group…" maxLength={60} autoFocus /><button className="primary-button" disabled={busy || !newGroupName.trim()}><Plus size={15} />Create group</button><button type="button" className="secondary-button" onClick={() => setShowGroupCreator(false)}>Cancel</button></form>}
            
          </> : <>
            {selectedGroup === 'all-tasks' ? <section className="panel group-detail-panel"><div className="panel-heading"><h2>{taskFilter === 'open' ? 'Open tasks' : taskFilter === 'today' ? 'Due today' : taskFilter === 'completed' ? 'Completed' : taskFilter === 'overdue' ? 'Overdue' : 'All tasks'}</h2>{taskFilter !== 'completed' && taskFilter !== 'overdue' && <button className="primary-button" onClick={() => openComposer()}><Plus size={16} />New task</button>}</div>{visibleTasks.length ? visibleTasks.map((task) => renderTask(task)) : <div className="empty-state"><strong>No matching tasks</strong></div>}</section> : <><section className="panel group-detail-panel"><div className="panel-heading"><h2>Open tasks</h2><button className="primary-button" onClick={() => openComposer(undefined, selectedGroup)}><Plus size={16} />New task</button></div>{visibleTasks.length ? visibleTasks.map((task) => renderTask(task)) : <div className="empty-state"><strong>Nothing on the list yet</strong><span>Add the first task to this group.</span></div>}</section>
            {completedTasks.filter((task) => task.group_id === selectedGroup).length > 0 && <section className="panel completed-panel"><div className="panel-heading"><h2>Completed</h2></div>{completedTasks.filter((task) => task.group_id === selectedGroup).map((task) => renderTask(task))}</section>}</>}
          </>}
        </>}
        {view === 'calendar' && <>
          <div className="page-heading calendar-page-heading"><div><h1>Calendar</h1></div><button className="primary-button" onClick={() => openComposer(calendarDate)}><Plus size={17} />New task</button></div>
          <section className="calendar-panel panel">
            <div className="calendar-toolbar"><div className="calendar-date-controls"><button className="icon-button" onClick={() => moveCalendar(-1)} aria-label="Previous period"><ChevronLeft size={19} /></button><button className="calendar-heading-button" onClick={() => setCalendarDate(new Date())}>{calendarHeading}</button><button className="icon-button" onClick={() => moveCalendar(1)} aria-label="Next period"><ChevronRight size={19} /></button><button className="today-button" onClick={() => setCalendarDate(new Date())}>Today</button></div><div className="calendar-view-switch">{(['month', 'week', 'day'] as CalendarMode[]).map((mode) => <button key={mode} className={calendarMode === mode ? 'selected' : ''} onClick={() => setCalendarMode(mode)}>{mode[0].toUpperCase() + mode.slice(1)}</button>)}</div></div>
            {calendarMode !== 'day' ? <div className={`calendar-grid calendar-${calendarMode}`}><div className="calendar-weekdays">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <span key={day}>{day}</span>)}</div><div className="calendar-days">{calendarDays.map((day) => <div key={day.toISOString()} className={`calendar-cell ${calendarMode === 'month' && !isSameMonth(day, calendarDate) ? 'outside-month' : ''} ${isToday(day) ? 'is-today' : ''} `}><button className="calendar-day-number" onClick={() => { setCalendarDate(day); setCalendarMode('day') }}>{format(day, 'd')}</button><div className="calendar-cell-tasks">{tasksForDay(day).slice(0, calendarMode === 'month' ? 3 : 8).map(renderCalendarTask)}{tasksForDay(day).length > (calendarMode === 'month' ? 3 : 8) && <span className="more-events">+{tasksForDay(day).length - (calendarMode === 'month' ? 3 : 8)} more</span>}</div><button className="calendar-add" onClick={() => openComposer(day)} aria-label={`Add task on ${format(day, 'd MMMM')}`}><Plus size={13} /></button></div>)}</div></div> : <div className="calendar-day-view"><div className="day-view-date"><span>{format(calendarDate, 'EEEE')}</span><strong>{format(calendarDate, 'd')}</strong><small>{format(calendarDate, 'MMMM yyyy')}</small></div><div className="day-view-tasks">{tasksForDay(calendarDate).length ? tasksForDay(calendarDate).map((task) => renderTask(task)) : <div className="empty-state"><div className="empty-icon"><CalendarDays size={19} /></div><strong>No tasks scheduled</strong><span>There is nothing due on this day yet.</span><button className="text-button" onClick={() => openComposer(calendarDate)}><Plus size={14} />Add a task</button></div>}</div></div>}
            <div className="calendar-legend"><span><i className="legend-purple" />Task</span><span>Click a task to mark it complete or reopen it.</span></div>
          </section>
        </>}
        {view === 'stats' && <>
          <div className="page-heading insights-page-heading"><div><h1>Your activity</h1></div></div>
          <div className="insight-highlight"><div><span className="insight-kicker">THIS WEEK</span><strong>{completedThisWeek.length} tasks completed</strong><p>{completedThisWeek.length === completedLastWeek.length ? 'Same number as last week' : completedThisWeek.length > completedLastWeek.length ? `${completedThisWeek.length - completedLastWeek.length} more than last week` : `${completedLastWeek.length - completedThisWeek.length} fewer than last week`}</p></div><div className="insight-highlight-icon"><TrendingUp size={25} /></div></div>
          <div className="insight-stats-grid"><div className="insight-stat"><span>Completed today</span><strong>{completedTodayCount}</strong></div><div className="insight-stat"><span>Completed this week</span><strong>{completedThisWeek.length}</strong></div><div className="insight-stat"><span>Created this week</span><strong>{createdThisWeek.length}</strong></div><div className="insight-stat"><span>Last week</span><strong>{completedLastWeek.length}</strong><small>{createdLastWeek.length} created · {completedLastWeek.length} completed</small></div></div>
          <section className="panel activity-chart-panel"><div className="panel-heading"><div><h2>Daily completions</h2></div><span className="chart-total">{completedThisWeek.length} total</span></div><div className="activity-legend"><span><i className="created-key" />Created</span><span><i className="completed-key" />Completed</span></div><div className="activity-bars">{weeklyBars.map((item) => { const max = Math.max(...weeklyBars.map((bar) => Math.max(bar.created, bar.completed)), 1); return <div className="activity-bar-column" key={item.day.toISOString()}><div className="activity-bar-pair"><div className="activity-bar-track created-track" title={`${item.created} created`}><span style={{ height: `${Math.max(item.created ? 8 : 3, item.created / max * 100)}%` }} /></div><div className="activity-bar-track completed-track" title={`${item.completed} completed`}><span style={{ height: `${Math.max(item.completed ? 8 : 3, item.completed / max * 100)}%` }} /></div></div><div className="activity-bar-values"><b>{item.created}</b><b>{item.completed}</b></div><small>{format(item.day, 'EEE')}</small></div>})}</div></section>
          <div className="insight-bottom-grid"><section className="panel insight-note-panel"><h2>{bestDay.completed ? `${format(bestDay.day, 'EEEE')} was your strongest day` : 'Your week is just getting started'}</h2><p className="muted">{bestDay.completed ? `You completed ${bestDay.completed} ${bestDay.completed === 1 ? 'task' : 'tasks'} that day.` : 'Complete a task and your activity will appear here.'}</p></section><section className="panel insight-note-panel"><span className="insight-kicker">ALL TIME</span><h2>{completedTasks.length} tasks finished</h2></section></div>
          <section className="panel insight-groups-panel"><div className="panel-heading"><div><h2>Group activity</h2></div></div>{groupProgress.length ? groupProgress.map((group) => <div className="insight-group-row" key={group.id}><span className="insight-group-dot" style={{ background: group.color }} /><span>{group.name}</span><div className="insight-group-track"><i style={{ width: `${completedTasks.length ? group.done / completedTasks.length * 100 : 0}%`, background: group.color }} /></div><strong>{group.done}</strong></div>) : <div className="empty-inline">Create a group to start tracking activity by area.</div>}</section>
        </>}
        {view === 'settings' && <>
          <div className="page-heading"><div><p className="eyebrow">YOUR WORKSPACE</p><h1>Settings</h1><p className="muted">A few account and workspace details.</p></div></div>
          <section className="panel account-panel"><div className="panel-heading"><div><h2>Account</h2><p className="muted">Signed in to your personal workspace</p></div></div><div className="account-email">{session.user.email}</div><button className="secondary-button" onClick={() => void signOut()}><LogOut size={15} />Sign out</button></section>
          <section className="panel settings-panel"><div className="panel-heading"><div><h2>Calendar preference</h2><p className="muted">Choose the view that opens when you visit Calendar.</p></div></div><div className="calendar-view-switch settings-view-switch">{(['month', 'week', 'day'] as CalendarMode[]).map((mode) => <button key={mode} className={calendarMode === mode ? 'selected' : ''} onClick={() => setCalendarMode(mode)}>{mode[0].toUpperCase() + mode.slice(1)}</button>)}</div></section>
        </>}
      </div>
    </main>
    {showComposer && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowComposer(false) }}><form className="task-modal task-editor" onSubmit={(event) => void (editingTaskId ? saveTask(event) : addTask(event))}><div className="modal-heading"><div><span className="insight-kicker">TASK DETAILS</span><h2>{editingTaskId ? 'Edit task' : 'Create a task'}</h2><p className="muted">{editingTaskId ? 'Update any of the task details below.' : 'Add the details now, or keep it simple.'}</p></div><button type="button" className="icon-button" onClick={() => setShowComposer(false)} aria-label="Close"><X size={19} /></button></div><label htmlFor="task-title">Task name</label><input id="task-title" autoFocus value={newTitle} onChange={(event) => setNewTitle(event.target.value)} placeholder="What do you need to get done?" maxLength={200} required /><label htmlFor="task-description">Description <span className="optional">(optional)</span></label><textarea id="task-description" className="task-description-input" value={newDescription} onChange={(event) => setNewDescription(event.target.value)} placeholder="Add notes, links or useful details…" rows={3} maxLength={4000} /><div className="form-row task-group-row"><div><label htmlFor="task-group">Group</label><select id="task-group" value={newGroup} onChange={(event) => setNewGroup(event.target.value)}><option value="">No group</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></div></div><div className="form-row task-schedule-row"><div><label htmlFor="task-date">Due date <span className="optional">(optional)</span></label><input id="task-date" type="date" value={newDueDate} onChange={(event) => setNewDueDate(event.target.value)} /></div><div className="task-time-fields"><label>Time slot <span className="optional">(optional)</span></label><div><input aria-label="Start time" type="time" value={newStartTime} onChange={(event) => setNewStartTime(event.target.value)} /><span>to</span><input aria-label="End time" type="time" value={newEndTime} onChange={(event) => setNewEndTime(event.target.value)} /></div></div></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowComposer(false)}>Cancel</button><button className="primary-button" disabled={busy || !newTitle.trim()}>{busy ? 'Saving…' : editingTaskId ? 'Save changes' : <><Plus size={16} />Create task</>}</button></div></form></div>}
    {notice && <button className="toast" onClick={() => setNotice('')}><Check size={15} />{notice}<X size={14} /></button>}
  </div>
}
export default App

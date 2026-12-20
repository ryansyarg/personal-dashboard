import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Activity, ArrowDownRight, ArrowUpRight, CalendarDays, Check, CheckCheck,
  ChevronDown, Circle, CircleHelp, Clock3, Command, LayoutDashboard, ListTodo,
  LogOut, Menu, Plus, Search, Settings2, Sparkles, Target, TrendingUp, X,
} from 'lucide-react'
import { format, isToday, isTomorrow, parseISO } from 'date-fns'
import { supabase, isSupabaseConfigured } from './lib/supabase'
import type { Session } from '@supabase/supabase-js'
import type { Task, TaskGroup, TaskPriority, TaskStatus } from './types'

type View = 'overview' | 'tasks' | 'calendar' | 'stats' | 'settings'

const navItems: { id: View; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'tasks', label: 'Tasks', icon: ListTodo },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'stats', label: 'Insights', icon: Activity },
]

const groupPalette = ['#8b7cf6', '#38bdf8', '#34d399', '#f59e0b', '#f472b6', '#a3a3a3']

function dateLabel(date: string | null) {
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
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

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
    if (!supabase) {
      setAuthLoading(false)
      return
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (data.session?.user) void loadWorkspace(data.session.user.id)
      setAuthLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      if (nextSession?.user) {
        window.setTimeout(() => void loadWorkspace(nextSession.user.id), 0)
      } else {
        setGroups([])
        setTasks([])
      }
    })
    return () => listener.subscription.unsubscribe()
  }, [loadWorkspace])

  const activeTasks = useMemo(() => tasks.filter((task) => task.status !== 'done'), [tasks])
  const completedTasks = useMemo(() => tasks.filter((task) => task.status === 'done'), [tasks])
  const todayTasks = useMemo(() => activeTasks.filter((task) => task.due_date === format(new Date(), 'yyyy-MM-dd')), [activeTasks])
  const overdueTasks = useMemo(() => activeTasks.filter((task) => task.due_date && task.due_date < format(new Date(), 'yyyy-MM-dd')), [activeTasks])
  const visibleTasks = useMemo(() => tasks.filter((task) => {
    const groupMatch = selectedGroup === 'all' || task.group_id === selectedGroup
    const searchMatch = task.title.toLowerCase().includes(search.toLowerCase())
    const statusMatch = view !== 'tasks' || task.status !== 'done'
    return groupMatch && searchMatch && statusMatch
  }), [tasks, selectedGroup, search, view])

  async function handleSignIn(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !email.trim()) return
    setBusy(true)
    setAuthError('')
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    })
    if (error) setAuthError(error.message)
    else setMagicLinkSent(true)
    setBusy(false)
  }

  async function signOut() {
    if (!supabase) return
    await supabase.auth.signOut()
  }

  async function addTask(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !session?.user || !newTitle.trim()) return
    setBusy(true)
    const { data, error } = await supabase.from('tasks').insert({
      user_id: session.user.id,
      title: newTitle.trim(),
      group_id: newGroup || null,
      priority: newPriority,
      due_date: newDueDate || null,
    }).select().single()
    if (error) setNotice(error.message)
    else {
      setTasks((current) => [data as Task, ...current])
      setNewTitle('')
      setNewDueDate('')
      setNewPriority('medium')
      setShowComposer(false)
      setNotice('Task added')
    }
    setBusy(false)
  }

  async function toggleTask(task: Task) {
    if (!supabase) return
    const nextStatus: TaskStatus = task.status === 'done' ? 'todo' : 'done'
    const { error } = await supabase.from('tasks').update({
      status: nextStatus,
      completed_at: nextStatus === 'done' ? new Date().toISOString() : null,
    }).eq('id', task.id)
    if (error) setNotice(error.message)
    else setTasks((current) => current.map((item) => item.id === task.id ? { ...item, status: nextStatus, completed_at: nextStatus === 'done' ? new Date().toISOString() : null } : item))
  }

  async function addGroup(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !session?.user || !newGroupName.trim()) return
    setBusy(true)
    const { data, error } = await supabase.from('task_groups').insert({
      user_id: session.user.id,
      name: newGroupName.trim(),
      color: groupPalette[groups.length % groupPalette.length],
      sort_order: groups.length,
    }).select().single()
    if (error) setNotice(error.message)
    else {
      setGroups((current) => [...current, data as TaskGroup])
      setNewGroupName('')
      setNotice('Group created')
    }
    setBusy(false)
  }

  if (authLoading) return <div className="screen-center"><div className="loader" /><span>Preparing your workspace</span></div>

  if (!isSupabaseConfigured || !supabase) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="brand-mark"><Command size={22} /></div>
          <p className="eyebrow">PERSONAL WORKSPACE</p>
          <h1>Almost there.</h1>
          <p className="muted">Add your Supabase project details to connect your dashboard.</p>
          <div className="setup-steps">
            <p><span>01</span> Copy <code>.env.example</code> to <code>.env</code></p>
            <p><span>02</span> Add your Supabase URL and publishable key</p>
            <p><span>03</span> Restart the development server</p>
          </div>
          <p className="tiny muted">Your database is ready. This connects the app to your private workspace.</p>
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="brand-mark"><Command size={22} /></div>
          <p className="eyebrow">PERSONAL WORKSPACE</p>
          <h1>{magicLinkSent ? 'Check your inbox.' : 'Make space to focus.'}</h1>
          <p className="muted">{magicLinkSent ? 'Your sign-in link is on its way. Open it on this device to continue.' : 'A calmer place to organise tasks, plan your time and see your progress.'}</p>
          {magicLinkSent ? (
            <div className="success-note"><Check size={17} /> Sign-in link sent to {email}</div>
          ) : (
            <form className="auth-form" onSubmit={handleSignIn}>
              <label htmlFor="email">Email address</label>
              <input id="email" type="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required />
              {authError && <p className="form-error">{authError}</p>}
              <button className="primary-button full-button" disabled={busy}>{busy ? 'Sending link…' : 'Continue with email'} <ArrowUpRight size={16} /></button>
            </form>
          )}
          <p className="tiny muted auth-foot">Secure sign-in powered by Supabase. No password needed.</p>
        </div>
      </div>
    )
  }

  const firstName = session.user.email?.split('@')[0] ?? 'there'
  const completion = tasks.length ? Math.round((completedTasks.length / tasks.length) * 100) : 0

  function renderTask(task: Task) {
    const group = groups.find((item) => item.id === task.group_id)
    return (
      <div className="task-row" key={task.id}>
        <button className={`task-check ${task.status === 'done' ? 'checked' : ''}`} onClick={() => void toggleTask(task)} aria-label={task.status === 'done' ? 'Reopen task' : 'Complete task'}>
          {task.status === 'done' ? <Check size={14} /> : <Circle size={17} />}
        </button>
        <div className="task-main">
          <span className={task.status === 'done' ? 'task-title is-done' : 'task-title'}>{task.title}</span>
          <div className="task-meta">
            {group && <span className="group-tag"><i style={{ background: group.color }} />{group.name}</span>}
            {task.due_date && <span className={task.due_date < format(new Date(), 'yyyy-MM-dd') && task.status !== 'done' ? 'due overdue' : 'due'}><CalendarDays size={12} />{dateLabel(task.due_date)}</span>}
          </div>
        </div>
        <span className={`priority priority-${task.priority}`}>{task.priority}</span>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNavOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark small"><Command size={18} /></div>
          <span>personal<span className="brand-light">space</span></span>
          <button className="icon-button mobile-close" onClick={() => setMobileNavOpen(false)} aria-label="Close navigation"><X size={18} /></button>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="main-nav">
          {navItems.map((item) => {
            const Icon = item.icon
            return <button key={item.id} className={view === item.id ? 'nav-link active' : 'nav-link'} onClick={() => { setView(item.id); setMobileNavOpen(false) }}><Icon size={17} />{item.label}{item.id === 'tasks' && <span className="nav-count">{activeTasks.length}</span>}</button>
          })}
        </nav>
        <div className="sidebar-section">
          <div className="section-heading"><span>YOUR GROUPS</span><button className="subtle-icon" onClick={() => setView('settings')} aria-label="Manage groups"><Plus size={15} /></button></div>
          <button className={selectedGroup === 'all' ? 'group-link selected' : 'group-link'} onClick={() => { setSelectedGroup('all'); setView('tasks') }}><span className="group-dot all-dot" />All tasks<span className="group-count">{tasks.length}</span></button>
          {groups.map((group) => <button key={group.id} className={selectedGroup === group.id ? 'group-link selected' : 'group-link'} onClick={() => { setSelectedGroup(group.id); setView('tasks') }}><span className="group-dot" style={{ background: group.color }} />{group.name}<span className="group-count">{tasks.filter((task) => task.group_id === group.id && task.status !== 'done').length}</span></button>)}
          {groups.length === 0 && <p className="empty-groups">Your groups will appear here.</p>}
        </div>
        <div className="sidebar-bottom">
          <button className="nav-link" onClick={() => setView('settings')}><Settings2 size={17} />Settings</button>
          <div className="profile-chip">
            <div className="avatar">{firstName.slice(0, 1).toUpperCase()}</div>
            <div className="profile-copy"><strong>{firstName}</strong><span>Personal account</span></div>
            <button className="subtle-icon" onClick={() => void signOut()} aria-label="Sign out"><LogOut size={15} /></button>
          </div>
        </div>
      </aside>

      {mobileNavOpen && <button className="mobile-scrim" onClick={() => setMobileNavOpen(false)} aria-label="Close navigation overlay" />}
      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><button className="icon-button mobile-menu" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation"><Menu size={19} /></button><span>Workspace</span><span className="crumb-separator">/</span><strong>{navItems.find((item) => item.id === view)?.label ?? 'Settings'}</strong></div>
          <div className="topbar-actions"><span className="today-label">{format(new Date(), 'EEEE, d MMMM')}</span><button className="avatar top-avatar" onClick={() => setView('settings')} aria-label="Open settings">{firstName.slice(0, 1).toUpperCase()}</button></div>
        </header>

        <div className="page-content">
          {view === 'overview' && <>
            <div className="page-heading"><div><p className="eyebrow">YOUR OVERVIEW</p><h1>Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}, {firstName}.</h1><p className="muted">A little progress each day adds up. Here's your workspace at a glance.</p></div><button className="primary-button" onClick={() => setShowComposer(true)}><Plus size={17} />New task</button></div>
            <div className="stats-grid">
              <div className="stat-card"><div className="stat-top"><span>Open tasks</span><ListTodo size={17} /></div><strong>{activeTasks.length}</strong><small>Across all your groups</small></div>
              <div className="stat-card"><div className="stat-top"><span>Due today</span><CalendarDays size={17} /></div><strong>{todayTasks.length}</strong><small>{overdueTasks.length ? `${overdueTasks.length} overdue` : 'You are up to date'}</small></div>
              <div className="stat-card"><div className="stat-top"><span>Completed</span><CheckCheck size={17} /></div><strong>{completedTasks.length}</strong><small>Tasks finished so far</small></div>
              <div className="stat-card"><div className="stat-top"><span>Completion</span><Target size={17} /></div><strong>{completion}<em>%</em></strong><small>Of all tasks created</small></div>
            </div>
            <div className="overview-grid">
              <section className="panel task-panel"><div className="panel-heading"><div><h2>Today's focus</h2><p className="muted">The tasks with a deadline today</p></div><button className="text-button" onClick={() => setView('tasks')}>View all <ArrowUpRight size={14} /></button></div>
                {todayTasks.length ? todayTasks.map(renderTask) : <div className="empty-state"><div className="empty-icon"><Sparkles size={19} /></div><strong>Nothing due today</strong><span>Enjoy the breathing room or add a task when you're ready.</span></div>}
              </section>
              <section className="panel progress-panel"><div className="panel-heading"><div><h2>Overall progress</h2><p className="muted">Your task completion</p></div><TrendingUp size={17} className="panel-icon" /></div>
                <div className="progress-ring-wrap"><div className="progress-ring" style={{ background: `conic-gradient(#8b7cf6 ${completion * 3.6}deg, #262936 0deg)` }}><div className="progress-ring-inner"><strong>{completion}%</strong><span>complete</span></div></div></div>
                <div className="progress-legend"><span><i className="legend-purple" />Completed <b>{completedTasks.length}</b></span><span><i className="legend-grey" />Remaining <b>{activeTasks.length}</b></span></div>
              </section>
            </div>
            <section className="panel recent-panel"><div className="panel-heading"><div><h2>Recently added</h2><p className="muted">Your latest tasks</p></div><button className="text-button" onClick={() => setView('tasks')}>All tasks <ArrowUpRight size={14} /></button></div>
              {tasks.slice(0, 4).length ? tasks.slice(0, 4).map(renderTask) : <div className="empty-inline">No tasks yet. Add your first one to get started.</div>}
            </section>
          </>}

          {view === 'tasks' && <>
            <div className="page-heading"><div><p className="eyebrow">STAY ON TRACK</p><h1>Your tasks</h1><p className="muted">Keep the important things moving.</p></div><button className="primary-button" onClick={() => setShowComposer(true)}><Plus size={17} />New task</button></div>
            <div className="toolbar"><div className="search-box"><Search size={16} /><input placeholder="Search tasks..." value={search} onChange={(event) => setSearch(event.target.value)} /></div><button className="filter-button" onClick={() => setSelectedGroup('all')}>All groups <ChevronDown size={14} /></button></div>
            <section className="panel all-tasks-panel"><div className="panel-heading"><div><h2>{selectedGroup === 'all' ? 'All open tasks' : groups.find((group) => group.id === selectedGroup)?.name}</h2><p className="muted">{visibleTasks.length} tasks shown</p></div></div>
              {visibleTasks.length ? visibleTasks.map(renderTask) : <div className="empty-state"><div className="empty-icon"><ListTodo size={19} /></div><strong>No tasks found</strong><span>Try another search or add a new task.</span></div>}
            </section>
            {completedTasks.length > 0 && <section className="panel completed-panel"><div className="panel-heading"><div><h2>Completed</h2><p className="muted">{completedTasks.length} finished tasks</p></div></div>{completedTasks.slice(0, 5).map(renderTask)}</section>}
          </>}

          {view === 'calendar' && <>
            <div className="page-heading"><div><p className="eyebrow">PLAN AHEAD</p><h1>Upcoming</h1><p className="muted">A simple view of what's coming up next.</p></div><button className="primary-button" onClick={() => setShowComposer(true)}><Plus size={17} />New task</button></div>
            <section className="panel"><div className="panel-heading"><div><h2>Next 14 days</h2><p className="muted">Tasks with a due date, in date order</p></div></div>
              {activeTasks.filter((task) => task.due_date).sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? '')).length
                ? activeTasks.filter((task) => task.due_date).sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? '')).map(renderTask)
                : <div className="empty-state"><div className="empty-icon"><CalendarDays size={19} /></div><strong>Your calendar is clear</strong><span>Add due dates to tasks and they will appear here.</span></div>}
            </section>
          </>}

          {view === 'stats' && <>
            <div className="page-heading"><div><p className="eyebrow">SEE YOUR MOMENTUM</p><h1>Insights</h1><p className="muted">A snapshot of your activity in this workspace.</p></div></div>
            <div className="stats-grid"><div className="stat-card"><div className="stat-top"><span>Total tasks</span><ListTodo size={17} /></div><strong>{tasks.length}</strong><small>Including completed</small></div><div className="stat-card"><div className="stat-top"><span>Completed</span><CheckCheck size={17} /></div><strong>{completedTasks.length}</strong><small>Nice work</small></div><div className="stat-card"><div className="stat-top"><span>In progress</span><Activity size={17} /></div><strong>{tasks.filter((task) => task.status === 'in_progress').length}</strong><small>Currently underway</small></div><div className="stat-card"><div className="stat-top"><span>Overdue</span><Clock3 size={17} /></div><strong>{overdueTasks.length}</strong><small>Could use a review</small></div></div>
            <section className="panel"><div className="panel-heading"><div><h2>By group</h2><p className="muted">Open tasks across your areas</p></div></div>
              {groups.length ? groups.map((group) => { const count = activeTasks.filter((task) => task.group_id === group.id).length; return <div className="group-stat" key={group.id}><div><i style={{ background: group.color }} /><span>{group.name}</span></div><b>{count}</b><div className="mini-bar"><span style={{ width: `${activeTasks.length ? count / activeTasks.length * 100 : 0}%`, background: group.color }} /></div></div> }) : <div className="empty-inline">Create groups in Settings to organise your tasks.</div>}
            </section>
          </>}

          {view === 'settings' && <>
            <div className="page-heading"><div><p className="eyebrow">MAKE IT YOURS</p><h1>Settings</h1><p className="muted">Manage your workspace and preferences.</p></div></div>
            <section className="panel settings-panel"><div className="panel-heading"><div><h2>Task groups</h2><p className="muted">Create areas to organise different kinds of tasks.</p></div></div>
              <form className="inline-form" onSubmit={(event) => void addGroup(event)}><input value={newGroupName} onChange={(event) => setNewGroupName(event.target.value)} placeholder="e.g. Personal, Study, Projects" maxLength={60} /><button className="primary-button" disabled={busy || !newGroupName.trim()}><Plus size={16} />Add group</button></form>
              {groups.map((group) => <div className="settings-group" key={group.id}><span className="group-dot" style={{ background: group.color }} /><span>{group.name}</span><small>{tasks.filter((task) => task.group_id === group.id).length} tasks</small></div>)}
              {!groups.length && <div className="empty-inline">No groups yet. You can create your first one above.</div>}
            </section>
            <section className="panel account-panel"><div className="panel-heading"><div><h2>Account</h2><p className="muted">Your signed-in account</p></div></div><div className="account-email">{session.user.email}</div><button className="secondary-button" onClick={() => void signOut()}><LogOut size={15} />Sign out</button></section>
          </>}
        </div>
      </main>

      {showComposer && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowComposer(false) }}><form className="task-modal" onSubmit={(event) => void addTask(event)}><div className="modal-heading"><div><p className="eyebrow">QUICK CAPTURE</p><h2>New task</h2></div><button type="button" className="icon-button" onClick={() => setShowComposer(false)} aria-label="Close"><X size={19} /></button></div><label htmlFor="task-title">What needs doing?</label><input id="task-title" autoFocus value={newTitle} onChange={(event) => setNewTitle(event.target.value)} placeholder="Give your task a clear name" maxLength={200} required /><div className="form-row"><div><label htmlFor="task-group">Group</label><select id="task-group" value={newGroup} onChange={(event) => setNewGroup(event.target.value)}><option value="">No group</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></div><div><label htmlFor="task-priority">Priority</label><select id="task-priority" value={newPriority} onChange={(event) => setNewPriority(event.target.value as TaskPriority)}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></div></div><label htmlFor="task-date">Due date <span className="optional">(optional)</span></label><input id="task-date" type="date" value={newDueDate} onChange={(event) => setNewDueDate(event.target.value)} /><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowComposer(false)}>Cancel</button><button className="primary-button" disabled={busy || !newTitle.trim()}>{busy ? 'Saving…' : <><Plus size={16} />Create task</>}</button></div></form></div>}
      {notice && <button className="toast" onClick={() => setNotice('')}><Check size={15} />{notice}<X size={14} /></button>}
    </div>
  )
}

export default App

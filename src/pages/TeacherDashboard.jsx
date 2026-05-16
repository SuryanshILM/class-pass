import { useState, useEffect, useCallback } from 'react'
import { NavLink, Link } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import Header from '../components/Header'
import { ToastProvider, useToast } from '../components/Toast'
import { SensorAPI } from '../data/sensorData'
import { API } from '../services/api'
import { useSocket } from '../hooks/useSocket'

function TeacherContent({ viewOverride, setViewOverride }) {
  const currentView = viewOverride || 'booking'
  const setCurrentView = setViewOverride || (() => {})
  const [subject, setSubject] = useState('')
  const [prefBuilding, setPrefBuilding] = useState('all')
  const [prefCapacity, setPrefCapacity] = useState('30-100')
  const [duration, setDuration] = useState('1')
  const [suggested, setSuggested] = useState([])
  const [selectedChips, setSelectedChips] = useState(['Projector'])
  const [issueRoom, setIssueRoom] = useState('')
  const [issueDesc, setIssueDesc] = useState('')
  const [myBookings, setMyBookings] = useState([])
  const [buildings, setBuildings] = useState([])
  const [rooms, setRooms] = useState([])
  const [stats, setStats] = useState({})
  const [bookingLoading, setBookingLoading] = useState(false)
  const [attendance, setAttendance] = useState([])
  // AI Scheduling state
  const [aiSubject, setAiSubject] = useState('')
  const [aiBuilding, setAiBuilding] = useState('all')
  const [aiCapacity, setAiCapacity] = useState('40')
  const [aiDuration, setAiDuration] = useState('1')
  const [aiEquipment, setAiEquipment] = useState([])
  const [aiSuggestions, setAiSuggestions] = useState([])
  const [aiLoading, setAiLoading] = useState(false)
  const [aiConflicts, setAiConflicts] = useState([])
  const [autoScheduleResult, setAutoScheduleResult] = useState(null)
  // Embedded classrooms
  const [classroomList, setClassroomList] = useState([])
  const [clTotal, setClTotal] = useState(0)
  const [clPage, setClPage] = useState(1)
  const [clPages, setClPages] = useState(1)
  const [clFilter, setClFilter] = useState({ building: 'all', status: 'all', search: '' })

  const showToast = useToast()
  const user = SensorAPI.getLoggedInUser()

  useSocket({
    'classroom:update': () => loadSuggestions(),
    'booking:cancelled': () => loadBookings(),
    'attendance:punched': () => loadAttendance(),
    'attendance:unpunched': () => loadAttendance(),
  })

  const loadSuggestions = useCallback(async () => {
    const filters = { status: 'available', limit: 5 }
    if (prefBuilding !== 'all') filters.building = prefBuilding
    const result = await SensorAPI.getClassroomsAsync(filters)
    let available = result.classrooms || []
    if (prefCapacity) {
      const parts = prefCapacity.split('-').map(Number)
      const [min, max] = parts.length === 2 ? parts : [parts[0], Infinity]
      available = available.filter(c => c.capacity >= min && c.capacity <= max)
    }
    setSuggested(available.slice(0, 3))
  }, [prefBuilding, prefCapacity])

  const loadBookings = useCallback(async () => {
    if (user?.uid) {
      const result = await SensorAPI.getBookingsAsync(user.uid)
      setMyBookings(Array.isArray(result) ? result : [])
    }
  }, [user?.uid])

  const loadAttendance = useCallback(async () => {
    if (user?.uid) {
      const result = await API.getAttendanceToday(user.uid)
      if (Array.isArray(result)) setAttendance(result)
    }
  }, [user?.uid])

  const loadClassrooms = useCallback(async () => {
    const filters = { page: clPage, limit: 24 }
    if (clFilter.building !== 'all') filters.building = clFilter.building
    if (clFilter.status !== 'all') filters.status = clFilter.status
    if (clFilter.search) filters.search = clFilter.search
    const result = await SensorAPI.getClassroomsAsync(filters)
    setClassroomList(result.classrooms || [])
    setClTotal(result.total || 0)
    setClPages(result.pages || 1)
  }, [clPage, clFilter])

  useEffect(() => {
    loadSuggestions()
    loadBookings()
    loadAttendance()
  }, [loadSuggestions, loadBookings, loadAttendance])

  useEffect(() => {
    async function loadMeta() {
      const meta = await SensorAPI.getBuildingsAsync()
      if (meta.buildings) setBuildings(meta.buildings)
      const statsResult = await SensorAPI.getStatsAsync()
      if (statsResult?.counts) setStats(statsResult.counts)
      const r = await SensorAPI.getClassroomsAsync({ limit: 999 })
      const roomList = (r.classrooms || []).map(c => c.room).slice(0, 50)
      setRooms(roomList)
      if (roomList.length > 0 && !issueRoom) setIssueRoom(roomList[0])
    }
    loadMeta()
  }, [])

  useEffect(() => {
    if (currentView === 'classrooms') loadClassrooms()
  }, [currentView, loadClassrooms])

  const handleBook = async (room) => {
    if (!room) return showToast('No available rooms match your criteria', 'fa-exclamation-circle')
    setBookingLoading(true)
    const result = await SensorAPI.bookRoomAsync(
      room.room, user?.uid || 'T001', user?.name || 'Teacher',
      subject || 'Emergency Class', duration
    )
    if (result.success) {
      showToast(`Room ${room.room} booked for ${duration} hour(s)!`, 'fa-check-circle')
      loadSuggestions()
      loadBookings()
    } else {
      showToast(result.error || 'Booking failed', 'fa-exclamation-circle')
    }
    setBookingLoading(false)
  }

  const handleCancel = async (bookingId) => {
    const result = await SensorAPI.cancelBookingAsync(bookingId)
    if (result.success) {
      showToast('Booking cancelled!', 'fa-check-circle')
      loadBookings()
      loadSuggestions()
    }
  }

  const toggleChip = (chip) => {
    setSelectedChips(prev => prev.includes(chip) ? prev.filter(c => c !== chip) : [...prev, chip])
  }

  const toggleAiEquip = (eq) => {
    setAiEquipment(prev => prev.includes(eq) ? prev.filter(e => e !== eq) : [...prev, eq])
  }

  const handleReport = async () => {
    if (!issueDesc.trim()) return showToast('Please describe the issue', 'fa-exclamation-circle')
    const result = await SensorAPI.reportIssueAsync(issueRoom, selectedChips.join(', '), issueDesc, user?.name || 'Teacher')
    if (result.success) {
      showToast(`Issue reported for Room ${issueRoom}!`, 'fa-flag')
      setIssueDesc('')
    }
  }

  // ---- AI Scheduling ----
  const handleAiSuggest = async () => {
    setAiLoading(true)
    setAutoScheduleResult(null)
    try {
      const resp = await fetch('/api/scheduling/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teacherUid: user?.uid,
          department: user?.department || '',
          preferredBuilding: aiBuilding !== 'all' ? aiBuilding : '',
          requiredCapacity: parseInt(aiCapacity) || 40,
          duration: parseFloat(aiDuration) || 1,
          equipment: aiEquipment,
        }),
      })
      const data = await resp.json()
      if (data.success) {
        setAiSuggestions(data.suggestions || [])
        if (data.suggestions?.length === 0) {
          showToast('No rooms match your criteria right now', 'fa-info-circle')
        }
      }
    } catch (err) {
      showToast('Could not reach scheduling engine', 'fa-exclamation-circle')
    }
    // Check conflicts
    try {
      const conflResp = await fetch(`/api/scheduling/conflicts?teacherUid=${user?.uid || ''}`)
      const conflData = await conflResp.json()
      setAiConflicts(conflData.conflicts || [])
    } catch (_) {}
    setAiLoading(false)
  }

  const handleAutoSchedule = async () => {
    if (!aiSubject.trim()) return showToast('Enter a subject name first', 'fa-exclamation-circle')
    setAiLoading(true)
    try {
      const resp = await fetch('/api/scheduling/auto-schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teacherUid: user?.uid || 'T001',
          teacherName: user?.name || 'Teacher',
          department: user?.department || '',
          subject: aiSubject,
          preferredBuilding: aiBuilding !== 'all' ? aiBuilding : '',
          requiredCapacity: parseInt(aiCapacity) || 40,
          duration: parseFloat(aiDuration) || 1,
        }),
      })
      const data = await resp.json()
      if (data.success) {
        setAutoScheduleResult(data)
        showToast(data.message, 'fa-check-circle')
        loadBookings()
        loadSuggestions()
      } else {
        showToast(data.error || 'Auto-scheduling failed', 'fa-exclamation-circle')
      }
    } catch (err) {
      showToast('Backend error', 'fa-exclamation-circle')
    }
    setAiLoading(false)
  }

  const handleAiBook = async (room) => {
    setBookingLoading(true)
    const result = await SensorAPI.bookRoomAsync(
      room.room, user?.uid || 'T001', user?.name || 'Teacher',
      aiSubject || 'Makeup Class', aiDuration
    )
    if (result.success) {
      showToast(`Room ${room.room} booked via AI Scheduling!`, 'fa-check-circle')
      loadBookings()
      setAiSuggestions(prev => prev.filter(s => s.room !== room.room))
    } else {
      showToast(result.error || 'Booking failed', 'fa-exclamation-circle')
    }
    setBookingLoading(false)
  }

  const activeAttendance = attendance.filter(a => a.active)

  const STATUS_COLORS = {
    available: { bg: 'rgba(34,197,94,0.1)', color: '#16a34a' },
    lecture: { bg: 'rgba(239,68,68,0.1)', color: '#dc2626' },
    reserved: { bg: 'rgba(59,130,246,0.1)', color: '#2563eb' },
    'student-use': { bg: 'rgba(234,179,8,0.1)', color: '#ca8a04' },
    scheduled: { bg: 'rgba(100,116,139,0.1)', color: '#64748b' },
  }

  // ============= CAMERA VIEW =============
  if (currentView === 'camera') {
    return (
      <>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <button onClick={() => setCurrentView('booking')}
            style={{ padding: '8px 16px', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <i className="fas fa-arrow-left"></i> Back
          </button>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)' }}>
            <i className="fas fa-video" style={{ color: 'var(--accent)', marginRight: 8 }}></i>
            Live Detection Camera (Room 34-401)
          </h2>
        </div>
        <div className="panel" style={{ textAlign: 'center', background: '#000', padding: 0, overflow: 'hidden' }}>
           <img src="http://localhost:8080/feed" alt="Detector Stream" style={{ width: '100%', maxHeight: '600px', objectFit: 'contain', display: 'block' }} onError={(e) => { e.target.style.display = 'none'; e.target.nextElementSibling.style.display = 'block'; }} />
           <div style={{ padding: 60, textAlign: 'center', color: 'var(--text-lighter)', display: 'none' }}>
             <i className="fas fa-video-slash" style={{ fontSize: 48, marginBottom: 16 }}></i>
             <p>Detection script is offline or stream is not enabled.<br/>Run <code>python camera/detector.py --room 34-401 --camera 0 --stream</code> to view live feed here.</p>
           </div>
        </div>
      </>
    )
  }

  // ============= EMBEDDED CLASSROOM VIEW =============
  if (currentView === 'classrooms') {
    return (
      <>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <button onClick={() => setCurrentView('booking')}
            style={{ padding: '8px 16px', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <i className="fas fa-arrow-left"></i> Back
          </button>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)' }}>
            <i className="fas fa-building" style={{ color: 'var(--accent)', marginRight: 8 }}></i>
            Classroom Availability ({clTotal})
          </h2>
        </div>
        <div className="filters-bar" style={{ marginBottom: 16 }}>
          <span className="filter-label"><i className="fas fa-filter"></i> Filters:</span>
          <select className="filter-select" value={clFilter.building}
            onChange={e => { setClFilter(f => ({ ...f, building: e.target.value })); setClPage(1) }}>
            <option value="all">All Buildings</option>
            {buildings.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
          <select className="filter-select" value={clFilter.status}
            onChange={e => { setClFilter(f => ({ ...f, status: e.target.value })); setClPage(1) }}>
            <option value="all">All Statuses</option>
            <option value="available">Available</option>
            <option value="lecture">Lecture Running</option>
            <option value="reserved">Reserved</option>
            <option value="student-use">Student Use</option>
          </select>
          <div className="search-box">
            <i className="fas fa-search"></i>
            <input type="text" value={clFilter.search}
              onChange={e => { setClFilter(f => ({ ...f, search: e.target.value })); setClPage(1) }}
              placeholder="Search room..." />
          </div>
        </div>
        <div className="classroom-grid">
          {classroomList.length === 0 ? (
            <div className="no-results"><i className="fas fa-search"></i><h3>No classrooms found</h3></div>
          ) : classroomList.map(c => (
            <div className={`classroom-card ${c.status}`} key={c.id}>
              <div className="card-header">
                <span className="room-number">{c.room}</span>
                <span className="status-badge" style={{ background: (STATUS_COLORS[c.status] || STATUS_COLORS.available).bg, color: (STATUS_COLORS[c.status] || STATUS_COLORS.available).color }}>
                  {c.statusLabel || c.status}
                </span>
              </div>
              <div className="card-details">
                <div className="card-detail"><i className="fas fa-building"></i>{c.building} · {c.floor}</div>
                <div className="card-detail"><i className="fas fa-users"></i>Capacity: {c.capacity}</div>
              </div>
              <div className="card-footer">
                <span className="time-info"><i className="fas fa-clock"></i>{c.freeInfo}</span>
                {c.status === 'available' && (
                  <button className="btn btn-accent btn-sm" onClick={() => handleBook(c)} disabled={bookingLoading} style={{ fontSize: 11, padding: '4px 10px' }}>
                    <i className="fas fa-bolt"></i> Book
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        {clPages > 1 && (
          <div className="pagination" style={{ marginTop: 16 }}>
            <button disabled={clPage <= 1} onClick={() => setClPage(p => p - 1)} className="page-btn"><i className="fas fa-chevron-left"></i> Prev</button>
            <span className="page-label">Page {clPage} of {clPages}</span>
            <button disabled={clPage >= clPages} onClick={() => setClPage(p => p + 1)} className="page-btn">Next <i className="fas fa-chevron-right"></i></button>
          </div>
        )}
      </>
    )
  }

  // ============= AI SCHEDULING VIEW =============
  if (currentView === 'scheduling') {
    return (
      <>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <button onClick={() => setCurrentView('booking')}
            style={{ padding: '8px 16px', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <i className="fas fa-arrow-left"></i> Back
          </button>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)' }}>
            <i className="fas fa-robot" style={{ color: 'var(--accent)', marginRight: 8 }}></i>
            AI Smart Scheduling
          </h2>
        </div>

        {/* Conflict Warnings */}
        {aiConflicts.length > 0 && (
          <div style={{ marginBottom: 16, padding: '12px 16px', background: 'rgba(239,68,68,.06)', border: '1px solid rgba(239,68,68,.15)', borderRadius: 10, fontSize: 13 }}>
            <div style={{ fontWeight: 700, color: 'var(--danger)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
              <i className="fas fa-exclamation-triangle"></i> Active Conflicts
            </div>
            {aiConflicts.map((c, i) => (
              <div key={i} style={{ color: 'var(--text-light)', fontSize: 12, marginBottom: 3, paddingLeft: 20 }}>
                • {c.type}: {c.subject} in Room {c.room} ({c.time})
              </div>
            ))}
          </div>
        )}

        <div className="teacher-grid">
          {/* Left: AI Input */}
          <div>
            <div className="panel" style={{ marginBottom: 22 }}>
              <div className="panel-title"><i className="fas fa-brain"></i>Smart Room Finder</div>
              <div className="panel-subtitle">AI analyzes capacity, building proximity, equipment, and schedule conflicts</div>

              <div className="form-group"><label>Subject / Purpose</label>
                <input type="text" value={aiSubject} onChange={e => setAiSubject(e.target.value)} placeholder="e.g. Data Structures Makeup Class" />
              </div>
              <div className="form-group"><label>Preferred Building</label>
                <select value={aiBuilding} onChange={e => setAiBuilding(e.target.value)}>
                  <option value="all">Any Building</option>
                  {buildings.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <div className="form-group"><label>Required Capacity</label>
                <input type="number" value={aiCapacity} onChange={e => setAiCapacity(e.target.value)} min="10" max="500" placeholder="40" />
              </div>
              <div className="form-group"><label>Duration (Hours)</label>
                <select value={aiDuration} onChange={e => setAiDuration(e.target.value)}>
                  <option value="1">1 Hour</option><option value="2">2 Hours</option><option value="3">3 Hours</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, marginBottom: 8, display: 'block' }}>Required Equipment</label>
                <div className="report-options">
                  {['Projector', 'Whiteboard', 'Computer Lab', 'AC', 'WiFi', 'Smart Board'].map(eq => (
                    <span key={eq} className={`report-chip ${aiEquipment.includes(eq) ? 'selected' : ''}`} onClick={() => toggleAiEquip(eq)}>
                      <i className={`fas ${eq === 'Projector' ? 'fa-tv' : eq === 'Whiteboard' ? 'fa-chalkboard' : eq === 'Computer Lab' ? 'fa-desktop' : eq === 'AC' ? 'fa-snowflake' : eq === 'WiFi' ? 'fa-wifi' : 'fa-tablet-alt'}`}></i> {eq}
                    </span>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
                <button className="btn btn-accent" onClick={handleAiSuggest} disabled={aiLoading} style={{ flex: 1 }}>
                  <i className={`fas ${aiLoading ? 'fa-spinner fa-spin' : 'fa-magic'}`}></i>
                  {aiLoading ? 'Analyzing...' : 'Get AI Suggestions'}
                </button>
                <button className="btn btn-accent" onClick={handleAutoSchedule} disabled={aiLoading || !aiSubject.trim()}
                  style={{ flex: 1, background: 'linear-gradient(135deg, #8b5cf6, #6d28d9)' }}>
                  <i className={`fas ${aiLoading ? 'fa-spinner fa-spin' : 'fa-robot'}`}></i>
                  {aiLoading ? 'Scheduling...' : 'Auto-Schedule'}
                </button>
              </div>
            </div>

            {/* Auto-schedule result */}
            {autoScheduleResult && (
              <div className="panel" style={{ borderLeft: '4px solid #8b5cf6' }}>
                <div className="panel-title"><i className="fas fa-check-circle" style={{ color: '#8b5cf6' }}></i>Auto-Scheduled</div>
                <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8, color: 'var(--text)' }}>
                  {autoScheduleResult.message}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-light)' }}>
                  <div><strong>Room:</strong> {autoScheduleResult.room?.room}</div>
                  <div><strong>Building:</strong> {autoScheduleResult.room?.building}</div>
                  <div><strong>Capacity:</strong> {autoScheduleResult.room?.capacity}</div>
                  <div><strong>Booking ID:</strong> {autoScheduleResult.booking?.id}</div>
                </div>
              </div>
            )}
          </div>

          {/* Right: AI Results */}
          <div>
            <div className="panel">
              <div className="panel-title">
                <i className="fas fa-star"></i>AI Recommendations
                {aiSuggestions.length > 0 && (
                  <span style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 600, color: 'var(--accent)', background: 'rgba(232,118,45,.08)', padding: '3px 10px', borderRadius: 8 }}>
                    {aiSuggestions.length} match{aiSuggestions.length !== 1 ? 'es' : ''}
                  </span>
                )}
              </div>
              <div className="panel-subtitle">Rooms ranked by constraint-satisfaction score</div>

              {aiSuggestions.length === 0 ? (
                <div style={{ padding: '40px 20px', textAlign: 'center' }}>
                  <i className="fas fa-robot" style={{ fontSize: 36, color: 'var(--text-lighter)', opacity: 0.3, display: 'block', marginBottom: 14 }}></i>
                  <p style={{ fontSize: 13, color: 'var(--text-lighter)' }}>
                    Set your preferences and click "Get AI Suggestions" to find the best room.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
                  {aiSuggestions.map((room, idx) => (
                    <div key={room.id || idx} style={{
                      padding: '16px', borderRadius: 12, border: '1.5px solid var(--border)',
                      background: idx === 0 ? 'linear-gradient(135deg, rgba(34,197,94,.04), rgba(59,130,246,.04))' : '#fff',
                      transition: 'all .2s',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                        <div style={{
                          width: 32, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 14, fontWeight: 800,
                          background: idx === 0 ? 'linear-gradient(135deg, #16a34a, #059669)' : idx === 1 ? 'linear-gradient(135deg, #3b82f6, #2563eb)' : 'var(--text-lighter)',
                          color: '#fff',
                        }}>
                          #{idx + 1}
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 15, fontWeight: 700 }}>Room {room.room}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-lighter)' }}>{room.building} · {room.floor} · Capacity {room.capacity}</div>
                        </div>
                        <span style={{
                          fontSize: 11, padding: '3px 10px', borderRadius: 6, fontWeight: 700,
                          background: room.score >= 50 ? 'rgba(34,197,94,.1)' : room.score >= 30 ? 'rgba(59,130,246,.1)' : 'rgba(245,158,11,.1)',
                          color: room.score >= 50 ? '#16a34a' : room.score >= 30 ? '#2563eb' : '#f59e0b',
                        }}>
                          Score: {room.score}
                        </span>
                      </div>
                      {/* AI reasoning */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
                        {room.reasons?.map((r, ri) => (
                          <span key={ri} style={{ fontSize: 10, padding: '2px 8px', borderRadius: 4, background: 'var(--bg)', color: 'var(--text-light)', fontWeight: 500 }}>
                            {r}
                          </span>
                        ))}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{
                          fontSize: 11, fontWeight: 600,
                          color: room.aiRecommendation === 'Highly Recommended' ? '#16a34a' : room.aiRecommendation === 'Good Match' ? '#3b82f6' : '#f59e0b',
                        }}>
                          <i className="fas fa-robot" style={{ marginRight: 4 }}></i>{room.aiRecommendation}
                        </span>
                        <button className="btn btn-accent btn-sm" onClick={() => handleAiBook(room)} disabled={bookingLoading}
                          style={{ marginLeft: 'auto', fontSize: 11 }}>
                          <i className="fas fa-bolt"></i> Book This Room
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </>
    )
  }

  // ============= MAIN BOOKING VIEW =============
  return (
    <>
      {/* Stats */}
      <div className="stats-row">
        {[
          { icon: 'fa-fingerprint', color: 'green', value: activeAttendance.length, label: 'Active Attendance' },
          { icon: 'fa-door-open', color: 'blue', value: stats.available || 0, label: 'Available Rooms' },
          { icon: 'fa-calendar-check', color: 'orange', value: myBookings.length, label: 'My Bookings' },
          { icon: 'fa-exclamation-circle', color: 'red', value: stats.lecture || 0, label: 'Lectures Running' },
        ].map((s, i) => (
          <div className="stat-card" key={i}>
            <div className={`stat-icon ${s.color}`}><i className={`fas ${s.icon}`}></i></div>
            <div className="stat-info"><h3>{s.value}</h3><p>{s.label}</p></div>
          </div>
        ))}
      </div>

      <div className="teacher-grid">
        {/* Left: Emergency Booking */}
        <div>
          <div className="panel" style={{ marginBottom: 22 }}>
            <div className="panel-title"><i className="fas fa-bolt"></i>Emergency Booking</div>
            <div className="panel-subtitle">Quickly book the nearest available classroom</div>
            <div className="form-group"><label>Subject / Purpose</label><input type="text" value={subject} onChange={e => setSubject(e.target.value)} placeholder="e.g. Data Structures Lab" /></div>
            <div className="form-group"><label>Preferred Building</label>
              <select value={prefBuilding} onChange={e => setPrefBuilding(e.target.value)}>
                <option value="all">Any Building</option>
                {buildings.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
            <div className="form-group"><label>Required Capacity</label>
              <select value={prefCapacity} onChange={e => setPrefCapacity(e.target.value)}>
                <option value="20-50">20–50 Students</option>
                <option value="30-100">30–100 Students</option>
                <option value="50-150">50–150 Students</option>
                <option value="100-300">100–300 Students</option>
              </select>
            </div>
            <div className="form-group"><label>Duration (Hours)</label>
              <select value={duration} onChange={e => setDuration(e.target.value)}>
                <option value="1">1 Hour</option><option value="2">2 Hours</option><option value="3">3 Hours</option>
              </select>
            </div>
            {suggested.length > 0 && (
              <div className="suggestions-list">
                <div className="suggestions-title"><i className="fas fa-star"></i> Suggested Rooms</div>
                {suggested.map(room => (
                  <div className="suggested-room" key={room.id}>
                    <div className="room-icon"><i className="fas fa-door-open"></i></div>
                    <div className="room-info">
                      <h4>Room {room.room}</h4>
                      <p>{room.building}, {room.floor} · Capacity {room.capacity} · {room.type}</p>
                    </div>
                    <button className="btn btn-accent btn-sm" onClick={() => handleBook(room)} disabled={bookingLoading}>
                      <i className="fas fa-bolt"></i> Book
                    </button>
                  </div>
                ))}
              </div>
            )}
            {suggested.length === 0 && (
              <div className="no-suggestions">
                <i className="fas fa-info-circle"></i> No available rooms match your criteria. Try adjusting the filters.
              </div>
            )}
          </div>
          {myBookings.length > 0 && (
            <div className="panel">
              <div className="panel-title"><i className="fas fa-calendar-check"></i>My Active Bookings</div>
              <div className="panel-subtitle">Your current classroom reservations</div>
              <div className="bookings-list">
                {myBookings.map(b => (
                  <div className="booking-item" key={b.id}>
                    <div className="booking-info">
                      <strong>Room {b.room}</strong> — {b.subject}
                      <span className="booking-duration">{b.duration}</span>
                    </div>
                    <button className="btn btn-danger btn-sm" onClick={() => handleCancel(b.id)}>
                      <i className="fas fa-times"></i> Cancel
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Attendance + Report + Quick Actions */}
        <div>
          <div className="panel" style={{ marginBottom: 22 }}>
            <div className="panel-title"><i className="fas fa-fingerprint"></i>Attendance Status</div>
            <div className="panel-subtitle">Your current attendance overview</div>
            {activeAttendance.length > 0 ? (
              <div className="teacher-attendance-list">
                {activeAttendance.map(att => (
                  <div className="teacher-att-item" key={att.id}>
                    <div className="teacher-att-status"><span className="teacher-att-dot active"></span></div>
                    <div className="teacher-att-info">
                      <strong>{att.subject}</strong>
                      <span>Room {att.room} · Since {new Date(att.punchedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <div className="teacher-att-badge">Active ✅</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="teacher-att-empty">
                <i className="fas fa-clock"></i>
                <span>No active attendance. Punch from UMS Portal.</span>
              </div>
            )}
            <Link to="/ums" className="btn btn-accent" style={{ width: '100%', justifyContent: 'center', marginTop: 16 }}>
              <i className="fas fa-external-link-alt"></i> Open UMS Portal — Punch Attendance
            </Link>
          </div>

          <div className="panel" style={{ marginBottom: 22 }}>
            <div className="panel-title"><i className="fas fa-flag"></i>Report an Issue</div>
            <div className="panel-subtitle">Report equipment or facility problems</div>
            <div className="form-group"><label>Select Room</label>
              <select value={issueRoom} onChange={e => setIssueRoom(e.target.value)}>
                {rooms.map(r => <option key={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, marginBottom: 8, display: 'block' }}>Issue Type</label>
              <div className="report-options">
                {['Projector', 'Board', 'AC', 'Lights', 'WiFi'].map(c => (
                  <span key={c} className={`report-chip ${selectedChips.includes(c) ? 'selected' : ''}`} onClick={() => toggleChip(c)}>
                    <i className={`fas ${c === 'Projector' ? 'fa-tv' : c === 'Board' ? 'fa-chalkboard' : c === 'AC' ? 'fa-snowflake' : c === 'Lights' ? 'fa-lightbulb' : 'fa-wifi'}`}></i> {c}
                  </span>
                ))}
              </div>
            </div>
            <div className="form-group"><label>Description</label>
              <textarea value={issueDesc} onChange={e => setIssueDesc(e.target.value)} placeholder="Describe the issue briefly..."></textarea>
            </div>
            <button className="btn btn-danger" onClick={handleReport}><i className="fas fa-exclamation-circle"></i>Submit Report</button>
          </div>

          <div className="panel">
            <div className="panel-title"><i className="fas fa-th"></i>Quick Actions</div>
            <div className="quick-actions">
              {[
                { label: 'My Schedule', icon: 'fa-calendar-alt', link: '/ums' },
                { label: 'Browse Rooms', icon: 'fa-search', action: () => setCurrentView('classrooms') },
                { label: 'AI Scheduling', icon: 'fa-robot', action: () => setCurrentView('scheduling') },
                { label: 'Live Camera', icon: 'fa-video', action: () => setCurrentView('camera') },
              ].map((q, i) => (
                q.link ? (
                  <Link to={q.link} className="quick-action" key={i}>
                    <i className={`fas ${q.icon}`}></i><span>{q.label}</span>
                  </Link>
                ) : q.action ? (
                  <div className="quick-action" key={i} onClick={q.action} style={{ cursor: 'pointer' }}>
                    <i className={`fas ${q.icon}`}></i><span>{q.label}</span>
                  </div>
                ) : (
                  <div className="quick-action" key={i}>
                    <i className={`fas ${q.icon}`}></i><span>{q.label}</span>
                  </div>
                )
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

export default function TeacherDashboard() {
  const [currentView, setCurrentView] = useState('booking')

  return (
    <ToastProvider>
      <div className="dashboard">
        <Sidebar portalLabel="Teacher Portal">
          <div className={`nav-item ${currentView === 'booking' ? 'active' : ''}`} onClick={() => setCurrentView('booking')} style={{ cursor: 'pointer' }}><i className="fas fa-bolt"></i>Emergency Booking</div>
          <div className="nav-item" onClick={() => setCurrentView('classrooms')} style={{ cursor: 'pointer' }}><i className="fas fa-door-open"></i>Classroom Availability</div>
          <div className="nav-item" onClick={() => setCurrentView('scheduling')} style={{ cursor: 'pointer' }}><i className="fas fa-robot"></i>AI Smart Scheduling</div>
          <Link to="/ums" className="nav-item"><i className="fas fa-fingerprint"></i>UMS Attendance</Link>
          <div className="nav-item"><i className="fas fa-chart-bar"></i>Reports</div>
        </Sidebar>
        <div className="main" style={{ marginLeft: 'var(--sidebar-w)' }}>
          <Header roleBadge="Teacher" roleClass="teacher" />
          <div className="content"><TeacherContent viewOverride={currentView} setViewOverride={setCurrentView} /></div>
          <footer className="page-footer">© 2026 CLASS-PASS · Lovely Professional University, Phagwara, Punjab</footer>
        </div>
      </div>
    </ToastProvider>
  )
}

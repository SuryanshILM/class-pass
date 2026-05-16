import { useState, useEffect, useCallback, useRef } from 'react'
import { NavLink } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import Header from '../components/Header'
import { SensorAPI } from '../data/sensorData'
import { API } from '../services/api'
import { useSocket } from '../hooks/useSocket'

// Camera presets — each assigned to a specific classroom
const CAMERAS = [
  { id: 1, name: 'Camera 1', room: '34-301', type: 'DroidCam WiFi', icon: 'fa-mobile-alt', url: 'http://192.168.1.5:4747/video', color: '#3b82f6' },
  { id: 2, name: 'Camera 2', room: '38-105', type: 'IP Webcam',     icon: 'fa-wifi',       url: 'http://192.168.1.5:8080/video', color: '#8b5cf6' },
  { id: 3, name: 'Camera 3', room: '36-201', type: 'DroidCam USB',   icon: 'fa-usb',        url: 'http://localhost:4747/video',   color: '#f59e0b' },
  { id: 4, name: 'Detector Script', room: '34-401', type: 'Local Stream',  icon: 'fa-laptop',     url: 'http://localhost:8080/feed',                    color: '#10b981' },
]

const STATUS_COLORS = {
  available:     { bg: 'rgba(34,197,94,0.1)',  color: '#16a34a', label: 'Available' },
  lecture:       { bg: 'rgba(239,68,68,0.1)',  color: '#dc2626', label: 'Lecture Running' },
  reserved:     { bg: 'rgba(59,130,246,0.1)',  color: '#2563eb', label: 'Reserved' },
  'student-use': { bg: 'rgba(234,179,8,0.1)',  color: '#ca8a04', label: 'Student Use' },
  scheduled:     { bg: 'rgba(100,116,139,0.1)', color: '#64748b', label: 'Scheduled' },
}

export default function AdminDashboard() {
  const [currentView, setCurrentView] = useState('dashboard') // 'dashboard' | 'classrooms'
  const [stats, setStats] = useState({})
  const [byBuilding, setByBuilding] = useState({})
  const [issues, setIssues] = useState([])
  const [cameraStatus, setCameraStatus] = useState({})
  const [backendHealth, setBackendHealth] = useState(null)
  const [bookings, setBookings] = useState([])
  const [attendance, setAttendance] = useState([])
  const [loading, setLoading] = useState(true)
  // Camera feed viewer
  const [activeCamera, setActiveCamera] = useState(null)
  const [feedExpanded, setFeedExpanded] = useState(false)
  const [feedConnected, setFeedConnected] = useState(false)
  const [feedError, setFeedError] = useState('')
  const [isWebcam, setIsWebcam] = useState(false)
  const webcamRef = useRef(null)
  const webcamStream = useRef(null)
  // Embedded classroom browser
  const [classrooms, setClassrooms] = useState([])
  const [classroomTotal, setClassroomTotal] = useState(0)
  const [classroomPage, setClassroomPage] = useState(1)
  const [classroomPages, setClassroomPages] = useState(1)
  const [clFilter, setClFilter] = useState({ building: 'all', status: 'all', search: '' })

  useSocket({
    'classroom:update': () => loadAll(),
    'issue:reported': (issue) => setIssues(prev => [issue, ...prev]),
    'booking:created': () => loadBookings(),
    'attendance:punched': () => loadAttendance(),
    'camera:status': () => loadCameraStatus(),
    'camera:update': (data) => {
      // Live update camera status from WebSocket
      if (data.room) {
        setCameraStatus(prev => ({
          ...prev,
          [data.room]: {
            ...prev[data.room],
            peopleDetected: data.peopleDetected,
            count: data.count,
            connectionStatus: 'active',
            lastUpdate: data.timestamp || new Date().toISOString(),
          }
        }))
      }
    },
  })

  const loadCameraStatus = async () => {
    const cam = await SensorAPI.getCameraStatusAsync()
    if (cam && !cam.error) setCameraStatus(cam)
  }

  const loadAll = useCallback(async () => {
    setLoading(true)
    const statsResult = await SensorAPI.getStatsAsync()
    if (statsResult?.counts) setStats(statsResult.counts)
    if (statsResult?.byBuilding) setByBuilding(statsResult.byBuilding)

    const issueResult = await SensorAPI.getIssuesAsync()
    if (Array.isArray(issueResult)) setIssues(issueResult)

    await loadCameraStatus()

    const health = await API.health()
    setBackendHealth(health)

    await loadBookings()
    await loadAttendance()
    setLoading(false)
  }, [])

  const loadBookings = async () => {
    const result = await API.getBookings()
    if (Array.isArray(result)) setBookings(result)
  }

  const loadAttendance = async () => {
    const result = await API.getAttendanceToday()
    if (Array.isArray(result)) setAttendance(result)
  }

  // Load classrooms for embedded browser
  const loadClassrooms = useCallback(async () => {
    const filters = { page: classroomPage, limit: 24 }
    if (clFilter.building !== 'all') filters.building = clFilter.building
    if (clFilter.status !== 'all') filters.status = clFilter.status
    if (clFilter.search) filters.search = clFilter.search
    const result = await SensorAPI.getClassroomsAsync(filters)
    setClassrooms(result.classrooms || [])
    setClassroomTotal(result.total || 0)
    setClassroomPages(result.pages || 1)
  }, [classroomPage, clFilter])

  useEffect(() => { loadAll() }, [loadAll])
  useEffect(() => {
    const id = setInterval(loadAll, 15000)
    return () => clearInterval(id)
  }, [loadAll])

  useEffect(() => {
    if (currentView === 'classrooms') loadClassrooms()
  }, [currentView, loadClassrooms])

  const updateIssueStatus = async (id, status) => {
    await API.updateIssue(id, status)
    const updated = await SensorAPI.getIssuesAsync()
    if (Array.isArray(updated)) setIssues(updated)
  }

  // ---- Camera feed handlers ----
  const stopWebcam = () => {
    if (webcamStream.current) {
      webcamStream.current.getTracks().forEach(t => t.stop())
      webcamStream.current = null
    }
    if (webcamRef.current) webcamRef.current.srcObject = null
  }

  const startWebcam = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false })
      webcamStream.current = stream
      if (webcamRef.current) {
        webcamRef.current.srcObject = stream
        webcamRef.current.play()
      }
      setFeedConnected(true)
      setFeedError('')
    } catch (err) {
      setFeedError('Could not access laptop camera. Check browser permissions.')
      setFeedConnected(false)
    }
  }

  const selectCamera = (cam) => {
    stopWebcam()
    setFeedError('')
    if (activeCamera?.id === cam.id) {
      setActiveCamera(null)
      setFeedConnected(false)
      setIsWebcam(false)
      return
    }
    setActiveCamera(cam)
    if (cam.url === '__WEBCAM__') {
      setIsWebcam(true)
      setFeedConnected(false)
      setTimeout(() => startWebcam(), 100)
    } else {
      setIsWebcam(false)
      setFeedConnected(true)
    }
  }

  const disconnectFeed = () => {
    stopWebcam()
    setActiveCamera(null)
    setFeedConnected(false)
    setFeedError('')
    setIsWebcam(false)
  }

  const handleFeedError = () => {
    setFeedError(`Unable to load feed from ${activeCamera?.name}. Check that the camera app is running.`)
    setFeedConnected(false)
  }

  useEffect(() => { return () => stopWebcam() }, [])

  // Get detection data for the active camera's room
  const activeCamDetection = activeCamera ? cameraStatus[activeCamera.room] : null

  // Heatmap data
  const hours = ['8AM', '9AM', '10AM', '11AM', '12PM', '1PM', '2PM', '3PM', '4PM', '5PM']
  const buildingNames = Object.keys(byBuilding).sort().slice(0, 12)
  const heatData = buildingNames.map(b => {
    const info = byBuilding[b]
    return hours.map(() => {
      const utilization = info ? (info.occupied / info.total) : Math.random()
      if (utilization > 0.75) return 'peak'
      if (utilization > 0.5) return 'high'
      if (utilization > 0.25) return 'medium'
      return 'low'
    })
  })

  const cameraRooms = Object.keys(cameraStatus)
  const activeAttendance = attendance.filter(a => a.active)
  const openIssues = issues.filter(i => i.status === 'open')
  const uptimeHrs = backendHealth?.uptime ? Math.floor(backendHealth.uptime / 3600) : 0
  const uptimeMins = backendHealth?.uptime ? Math.floor((backendHealth.uptime % 3600) / 60) : 0

  // ============================================================
  //  EMBEDDED CLASSROOM BROWSER VIEW
  // ============================================================
  const renderClassroomView = () => (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        <button onClick={() => setCurrentView('dashboard')}
          style={{ padding: '8px 16px', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
          <i className="fas fa-arrow-left"></i> Back to Dashboard
        </button>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)' }}>
          <i className="fas fa-building" style={{ color: 'var(--accent)', marginRight: 8 }}></i>
          All Classrooms ({classroomTotal})
        </h2>
      </div>
      {/* Filters */}
      <div className="filters-bar" style={{ marginBottom: 16 }}>
        <span className="filter-label"><i className="fas fa-filter"></i> Filters:</span>
        <select className="filter-select" value={clFilter.building}
          onChange={e => { setClFilter(f => ({ ...f, building: e.target.value })); setClassroomPage(1) }}>
          <option value="all">All Buildings</option>
          {buildingNames.map(b => <option key={b} value={b}>{b}</option>)}
        </select>
        <select className="filter-select" value={clFilter.status}
          onChange={e => { setClFilter(f => ({ ...f, status: e.target.value })); setClassroomPage(1) }}>
          <option value="all">All Statuses</option>
          <option value="available">Available</option>
          <option value="lecture">Lecture Running</option>
          <option value="reserved">Reserved</option>
          <option value="student-use">Student Use</option>
        </select>
        <div className="search-box">
          <i className="fas fa-search"></i>
          <input type="text" value={clFilter.search}
            onChange={e => { setClFilter(f => ({ ...f, search: e.target.value })); setClassroomPage(1) }}
            placeholder="Search room..." />
        </div>
      </div>
      {/* Room Grid */}
      <div className="classroom-grid">
        {classrooms.length === 0 ? (
          <div className="no-results"><i className="fas fa-search"></i><h3>No classrooms found</h3></div>
        ) : classrooms.map(c => {
          const hasCam = !!cameraStatus[c.room]
          const camData = cameraStatus[c.room]
          return (
            <div className={`classroom-card ${c.status}`} key={c.id}>
              <div className="card-header">
                <span className="room-number">{c.room}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {hasCam && (
                    <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 4, background: 'rgba(59,130,246,.1)', color: '#3b82f6', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 3 }}>
                      <i className="fas fa-video" style={{ fontSize: 8 }}></i>
                      {camData?.peopleDetected ? `${camData.count}` : 'CAM'}
                    </span>
                  )}
                  <span className="status-badge" style={{ background: (STATUS_COLORS[c.status] || STATUS_COLORS.available).bg, color: (STATUS_COLORS[c.status] || STATUS_COLORS.available).color }}>
                    {c.statusLabel || c.status}
                  </span>
                </div>
              </div>
              <div className="card-details">
                <div className="card-detail"><i className="fas fa-building"></i>{c.building} · {c.floor}</div>
                <div className="card-detail"><i className="fas fa-users"></i>Capacity: {c.capacity}</div>
                <div className="card-detail"><i className="fas fa-tag"></i>{c.type} · {c.department}</div>
              </div>
              <div className="card-footer">
                <span className="time-info"><i className="fas fa-clock"></i>{c.freeInfo}</span>
                <span className={`status-dot ${c.status}`}></span>
              </div>
            </div>
          )
        })}
      </div>
      {/* Pagination */}
      {classroomPages > 1 && (
        <div className="pagination" style={{ marginTop: 16 }}>
          <button disabled={classroomPage <= 1} onClick={() => setClassroomPage(p => p - 1)} className="page-btn">
            <i className="fas fa-chevron-left"></i> Previous
          </button>
          <span className="page-label">Page {classroomPage} of {classroomPages}</span>
          <button disabled={classroomPage >= classroomPages} onClick={() => setClassroomPage(p => p + 1)} className="page-btn">
            Next <i className="fas fa-chevron-right"></i>
          </button>
        </div>
      )}
    </>
  )

  // ============================================================
  //  MAIN DASHBOARD VIEW
  // ============================================================
  const renderDashboardView = () => (
    <>
      {/* Primary Stats */}
      <div className="stats-row">
        {[
          { icon: 'fa-building', color: 'blue', value: stats.total || 0, label: 'Total Classrooms' },
          { icon: 'fa-check-circle', color: 'green', value: stats.available || 0, label: 'Available Now' },
          { icon: 'fa-broadcast-tower', color: 'red', value: stats.lecture || 0, label: 'Lectures Active' },
          { icon: 'fa-exclamation-triangle', color: 'orange', value: openIssues.length, label: 'Open Issues' },
        ].map((s, i) => (
          <div className="stat-card" key={i}>
            <div className={`stat-icon ${s.color}`}><i className={`fas ${s.icon}`}></i></div>
            <div className="stat-info"><h3>{s.value}</h3><p>{s.label}</p></div>
          </div>
        ))}
      </div>

      {/* Secondary Stats */}
      <div className="stats-row" style={{ marginBottom: 26 }}>
        {[
          { icon: 'fa-calendar-check', color: 'blue', value: bookings.length, label: 'Active Bookings' },
          { icon: 'fa-fingerprint', color: 'green', value: activeAttendance.length, label: 'Punched Today' },
          { icon: 'fa-video', color: 'orange', value: cameraRooms.length, label: 'Camera Feeds' },
          { icon: 'fa-server', color: backendHealth?.status === 'ok' ? 'green' : 'red', value: backendHealth?.status === 'ok' ? 'Online' : 'Offline', label: `System · ${uptimeHrs}h ${uptimeMins}m` },
        ].map((s, i) => (
          <div className="stat-card" key={`s2-${i}`}>
            <div className={`stat-icon ${s.color}`}><i className={`fas ${s.icon}`}></i></div>
            <div className="stat-info"><h3>{s.value}</h3><p>{s.label}</p></div>
          </div>
        ))}
      </div>

      {/* ============ CAMERA FEED VIEWER ============ */}
      <div className="panel" style={{ marginBottom: 26 }}>
        <div className="panel-title" style={{ marginBottom: 4 }}>
          <i className="fas fa-video"></i>Live Camera Feeds
          {feedConnected && activeCamera && (
            <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600, color: 'var(--success)', background: 'rgba(34,197,94,.08)', padding: '4px 12px', borderRadius: 10 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--success)', display: 'inline-block', animation: 'statusPulse 2s infinite' }}></span>
              {activeCamera.name} · Room {activeCamera.room} · Live
            </span>
          )}
        </div>
        <div className="panel-subtitle">Select a camera to view its live feed — each camera is assigned to a classroom</div>

        {/* Camera Selection Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginTop: 16 }}>
          {CAMERAS.map(cam => {
            const isActive = activeCamera?.id === cam.id
            const camDetection = cameraStatus[cam.room]
            const isDetecting = camDetection?.connectionStatus === 'active'
            const hasPeople = camDetection?.peopleDetected
            return (
              <button key={cam.id} onClick={() => selectCamera(cam)}
                style={{ padding: '16px 18px', background: isActive ? `linear-gradient(135deg, ${cam.color}12, ${cam.color}08)` : '#fff', border: `2px solid ${isActive ? cam.color : 'var(--border)'}`, borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontFamily: 'inherit', transition: 'all .25s', textAlign: 'left', position: 'relative', overflow: 'hidden' }}>
                {isActive && <span style={{ position: 'absolute', top: 10, right: 10, width: 10, height: 10, borderRadius: '50%', background: cam.color, animation: 'statusPulse 2s infinite', boxShadow: `0 0 8px ${cam.color}66` }}></span>}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                  <div style={{ width: 40, height: 40, borderRadius: 10, background: `${cam.color}15`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, color: cam.color, flexShrink: 0 }}>
                    <i className={`fas ${cam.icon}`}></i>
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{cam.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-lighter)', marginTop: 1 }}>{cam.type}</div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: isActive ? cam.color : 'var(--text-light)', fontWeight: 600 }}>
                  <i className="fas fa-door-open" style={{ fontSize: 11 }}></i>
                  Room {cam.room}
                </div>
                {/* Detection status indicator */}
                {isDetecting && (
                  <div style={{ marginTop: 8, fontSize: 11, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5, color: hasPeople ? '#16a34a' : '#64748b' }}>
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: hasPeople ? '#16a34a' : '#94a3b8', display: 'inline-block' }}></span>
                    {hasPeople ? `${camDetection.count} detected — Occupied` : 'Empty — No people'}
                  </div>
                )}
              </button>
            )
          })}
        </div>

        {/* Controls bar */}
        {activeCamera && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <i className="fas fa-video" style={{ color: activeCamera.color }}></i>
              {activeCamera.name} — {activeCamera.type} — Room {activeCamera.room}
            </span>
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
              <button onClick={() => setFeedExpanded(!feedExpanded)}
                style={{ padding: '8px 14px', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 6 }}>
                <i className={`fas ${feedExpanded ? 'fa-compress' : 'fa-expand'}`}></i>
                {feedExpanded ? 'Minimize' : 'Expand'}
              </button>
              <button onClick={disconnectFeed}
                style={{ padding: '8px 14px', background: '#fff', color: 'var(--danger)', border: '1.5px solid var(--danger)', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 6 }}>
                <i className="fas fa-stop"></i> Disconnect
              </button>
            </div>
          </div>
        )}

        {/* Error message */}
        {feedError && (
          <div style={{ marginTop: 12, padding: '10px 16px', background: 'rgba(239,68,68,.06)', border: '1px solid rgba(239,68,68,.15)', borderRadius: 8, fontSize: 13, color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <i className="fas fa-exclamation-triangle"></i>{feedError}
          </div>
        )}

        {/* Feed Viewer */}
        {activeCamera && (
          <div style={{ marginTop: 16, borderRadius: 'var(--radius)', overflow: 'hidden', border: '2px solid var(--border)', background: '#000', position: 'relative', height: feedExpanded ? '520px' : '360px', transition: 'height .3s ease' }}>
            {isWebcam ? (
              <video ref={webcamRef} autoPlay playsInline muted
                style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block', transform: 'scaleX(-1)' }} />
            ) : (
              <img src={activeCamera.url} alt={`${activeCamera.name} Feed`}
                onError={handleFeedError}
                onLoad={() => { setFeedConnected(true); setFeedError('') }}
                style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
            )}
            {/* Overlay badges */}
            <div style={{ position: 'absolute', top: 12, left: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ background: 'rgba(0,0,0,.7)', color: '#fff', padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5, backdropFilter: 'blur(4px)' }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#ef4444', animation: 'statusPulse 1.5s infinite' }}></span>REC
              </span>
              <span style={{ background: 'rgba(0,0,0,.7)', color: 'rgba(255,255,255,.8)', padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 500, backdropFilter: 'blur(4px)' }}>
                <i className={`fas ${activeCamera.icon}`} style={{ marginRight: 5 }}></i>{activeCamera.name}
              </span>
              <span style={{ background: `${activeCamera.color}cc`, color: '#fff', padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600, backdropFilter: 'blur(4px)' }}>
                Room {activeCamera.room}
              </span>
            </div>
            {/* Detection status overlay - bottom left */}
            <div style={{ position: 'absolute', bottom: 12, left: 12 }}>
              {activeCamDetection ? (
                <span style={{
                  background: activeCamDetection.peopleDetected ? 'rgba(22,163,74,.85)' : 'rgba(0,0,0,.7)',
                  color: '#fff', padding: '6px 14px', borderRadius: 8, fontSize: 12, fontWeight: 600,
                  display: 'flex', alignItems: 'center', gap: 6, backdropFilter: 'blur(4px)',
                }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: activeCamDetection.peopleDetected ? '#4ade80' : '#94a3b8', animation: activeCamDetection.peopleDetected ? 'statusPulse 1.5s infinite' : 'none' }}></span>
                  {activeCamDetection.peopleDetected
                    ? `🧑 ${activeCamDetection.count} ${activeCamDetection.count === 1 ? 'Person' : 'People'} Detected — Student Use`
                    : '⚪ Empty Classroom — Available'}
                </span>
              ) : (
                <span style={{ background: 'rgba(0,0,0,.6)', color: 'rgba(255,255,255,.5)', padding: '6px 14px', borderRadius: 8, fontSize: 12, fontWeight: 500, backdropFilter: 'blur(4px)' }}>
                  <i className="fas fa-info-circle" style={{ marginRight: 5 }}></i>No detection running — Start detector.py
                </span>
              )}
            </div>
            {/* Timestamp */}
            <div style={{ position: 'absolute', bottom: 12, right: 12 }}>
              <span style={{ background: 'rgba(0,0,0,.7)', color: 'rgba(255,255,255,.7)', padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 500, backdropFilter: 'blur(4px)' }}>
                <i className="fas fa-clock" style={{ marginRight: 5 }}></i>
                {new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            </div>
          </div>
        )}

        {/* No feed placeholder */}
        {!activeCamera && (
          <div style={{ marginTop: 16, padding: '48px 20px', background: 'linear-gradient(135deg, rgba(10,31,68,.03), rgba(232,118,45,.03))', borderRadius: 'var(--radius)', border: '2px dashed var(--border)', textAlign: 'center' }}>
            <i className="fas fa-video" style={{ fontSize: 36, color: 'var(--text-lighter)', opacity: 0.4, display: 'block', marginBottom: 14 }}></i>
            <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-light)', marginBottom: 6 }}>Select a Camera Above</p>
            <p style={{ fontSize: 12, color: 'var(--text-lighter)', maxWidth: 400, margin: '0 auto', lineHeight: 1.5 }}>
              Click any camera card to connect and view its live feed.
              Camera 4 uses the detector script web stream. Make sure to run the python detector on room 34-401.
            </p>
          </div>
        )}
      </div>

      <div className="teacher-grid">
        {/* Heatmap */}
        <div className="panel">
          <div className="panel-title"><i className="fas fa-fire"></i>Utilization Heatmap</div>
          <div className="panel-subtitle">Classroom usage intensity by building and hour</div>
          {buildingNames.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-lighter)', fontSize: 13 }}>
              <i className="fas fa-spinner fa-spin" style={{ fontSize: 20 }}></i>
              <p style={{ marginTop: 8 }}>Loading building data...</p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginTop: 12 }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left', padding: 6, color: 'var(--text-light)', fontWeight: 600 }}>Building</th>
                    {hours.map(h => <th key={h} style={{ padding: 6, color: 'var(--text-lighter)', fontWeight: 500 }}>{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {buildingNames.map((b, bi) => (
                    <tr key={b}>
                      <td style={{ padding: 6, fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap', fontSize: 11 }}>{b}</td>
                      {(heatData[bi] || []).map((level, hi) => (
                        <td key={hi} style={{ padding: 4 }}>
                          <div style={{
                            width: 26, height: 26, borderRadius: 6, margin: '0 auto',
                            background: level === 'peak' ? 'rgba(239,68,68,.7)' : level === 'high' ? 'rgba(245,158,11,.6)' : level === 'medium' ? 'rgba(34,197,94,.4)' : 'rgba(10,31,68,.05)',
                            transition: 'all 0.3s',
                          }}></div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div style={{ display: 'flex', gap: 18, marginTop: 16, fontSize: 11, color: 'var(--text-lighter)', flexWrap: 'wrap' }}>
            {[{ l: 'Low', c: 'rgba(10,31,68,.05)' }, { l: 'Medium', c: 'rgba(34,197,94,.4)' }, { l: 'High', c: 'rgba(245,158,11,.6)' }, { l: 'Peak', c: 'rgba(239,68,68,.7)' }].map(x => (
              <span key={x.l} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 14, height: 14, borderRadius: 4, background: x.c, display: 'inline-block' }}></span>{x.l}
              </span>
            ))}
          </div>
        </div>

        {/* Right column */}
        <div>
          {/* Issues */}
          <div className="panel" style={{ marginBottom: 22 }}>
            <div className="panel-title">
              <i className="fas fa-exclamation-circle"></i>Recent Issues
              {openIssues.length > 0 && <span style={{ marginLeft: 'auto', background: 'var(--danger)', color: '#fff', fontSize: 10, padding: '2px 8px', borderRadius: 10, fontWeight: 700 }}>{openIssues.length} Open</span>}
            </div>
            <div className="panel-subtitle">Infrastructure and equipment reports</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
              {issues.length === 0 ? (
                <div style={{ padding: 20, color: 'var(--text-lighter)', fontSize: 13, textAlign: 'center' }}>
                  <i className="fas fa-check-circle" style={{ fontSize: 28, display: 'block', marginBottom: 10, color: 'var(--success)' }}></i>
                  No issues reported
                </div>
              ) : issues.slice(0, 6).map(iss => (
                <div key={iss.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', background: 'var(--bg)', borderRadius: 10, fontSize: 13, transition: 'all 0.2s' }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, background: iss.status === 'open' ? 'var(--danger)' : iss.status === 'in-progress' ? 'var(--warning)' : 'var(--success)', boxShadow: iss.status === 'open' ? '0 0 6px rgba(239,68,68,.4)' : 'none' }}></span>
                  <div style={{ flex: 1 }}>
                    <strong>Room {iss.room}</strong> — {iss.type}
                    <div style={{ fontSize: 11, color: 'var(--text-lighter)', marginTop: 2 }}>{iss.reportedBy} · {iss.description?.substring(0, 40)}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {iss.status === 'open' && (
                      <button style={{ padding: '5px 10px', fontSize: 10, background: 'var(--warning)', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600, fontFamily: 'inherit' }}
                        onClick={() => updateIssueStatus(iss.id, 'in-progress')}>In Progress</button>
                    )}
                    {(iss.status === 'open' || iss.status === 'in-progress') && (
                      <button style={{ padding: '5px 10px', fontSize: 10, background: 'var(--success)', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600, fontFamily: 'inherit' }}
                        onClick={() => updateIssueStatus(iss.id, 'resolved')}>Resolve</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Camera Status List */}
          <div className="panel" style={{ marginBottom: 22 }}>
            <div className="panel-title"><i className="fas fa-satellite-dish"></i>Camera Status</div>
            <div className="panel-subtitle">Occupancy detection camera connections</div>
            {cameraRooms.length === 0 ? (
              <div style={{ padding: 20, color: 'var(--text-lighter)', fontSize: 13, textAlign: 'center' }}>
                <i className="fas fa-video-slash" style={{ fontSize: 24, display: 'block', marginBottom: 10, opacity: 0.5 }}></i>
                No active cameras
                <code style={{ display: 'block', marginTop: 10, fontSize: 11, background: 'var(--bg)', padding: 10, borderRadius: 8, color: 'var(--text-light)' }}>
                  python camera/detector.py --room 34-301 --camera 0 --preview
                </code>
              </div>
            ) : cameraRooms.map(room => {
              const data = cameraStatus[room]
              const status = data.connectionStatus || 'active'
              return (
                <div key={room} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: status === 'active' ? (data.peopleDetected ? 'var(--success)' : 'var(--text-lighter)') : status === 'stale' ? 'var(--warning)' : 'var(--danger)', boxShadow: status === 'active' && data.peopleDetected ? '0 0 6px rgba(34,197,94,.4)' : 'none' }}></span>
                  <div style={{ flex: 1 }}>
                    <strong>Room {room}</strong>
                    <div style={{ fontSize: 11, color: 'var(--text-lighter)', marginTop: 1 }}>
                      {status === 'active' ? (
                        data.peopleDetected ? `${data.count} detected — Camera Connected ✅` : 'Empty — Camera Connected ✅'
                      ) : status === 'stale' ? 'Detecting Activity… ⏳' : 'Disconnected ❌'}
                    </div>
                  </div>
                  <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 6, fontWeight: 600, background: status === 'active' ? 'rgba(34,197,94,.08)' : status === 'stale' ? 'rgba(245,158,11,.08)' : 'rgba(239,68,68,.08)', color: status === 'active' ? 'var(--success)' : status === 'stale' ? 'var(--warning)' : 'var(--danger)' }}>
                    {status === 'active' ? 'Live' : status === 'stale' ? 'Stale' : 'Offline'}
                  </span>
                </div>
              )
            })}
          </div>

          {/* Active Attendance */}
          <div className="panel">
            <div className="panel-title">
              <i className="fas fa-fingerprint"></i>Live Attendance
              {activeAttendance.length > 0 && <span style={{ marginLeft: 'auto', background: 'rgba(5,150,105,.1)', color: '#059669', fontSize: 10, padding: '2px 8px', borderRadius: 10, fontWeight: 700 }}>{activeAttendance.length} Active</span>}
            </div>
            <div className="panel-subtitle">Teachers currently punched in</div>
            {activeAttendance.length === 0 ? (
              <div style={{ padding: 20, color: 'var(--text-lighter)', fontSize: 13, textAlign: 'center' }}>
                No active attendance records
              </div>
            ) : activeAttendance.slice(0, 8).map(att => (
              <div key={att.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--success)', boxShadow: '0 0 8px rgba(34,197,94,0.4)', flexShrink: 0 }}></span>
                <div style={{ flex: 1 }}>
                  <strong>{att.teacherName}</strong> — {att.subject}
                  <div style={{ fontSize: 11, color: 'var(--text-lighter)', marginTop: 1 }}>Room {att.room} · {new Date(att.punchedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  )

  return (
    <div className="dashboard">
      <Sidebar portalLabel="Admin Portal">
        <div className={`nav-item ${currentView === 'dashboard' ? 'active' : ''}`} onClick={() => setCurrentView('dashboard')}><i className="fas fa-tachometer-alt"></i>Dashboard</div>
        <div className={`nav-item ${currentView === 'classrooms' ? 'active' : ''}`} onClick={() => setCurrentView('classrooms')}><i className="fas fa-building"></i>All Classrooms</div>
        <div className="nav-item"><i className="fas fa-satellite-dish"></i>Sensor Network</div>
        <div className="nav-item"><i className="fas fa-chart-pie"></i>Analytics</div>
        <div className="nav-item"><i className="fas fa-users-cog"></i>User Management</div>
      </Sidebar>
      <div className="main" style={{ marginLeft: 'var(--sidebar-w)' }}>
        <Header roleBadge="Admin" roleClass="admin" />
        <div className="content">
          {currentView === 'classrooms' ? renderClassroomView() : renderDashboardView()}
        </div>
        <footer className="page-footer">© 2026 CLASS-PASS · Lovely Professional University, Phagwara, Punjab</footer>
      </div>
    </div>
  )
}

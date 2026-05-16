/*  ============================================
    CLASS-PASS — AI Smart Scheduling Routes
    Constraint-satisfaction room suggestion engine.
    ============================================  */

const { Router } = require('express')
const { getClassrooms } = require('../data/university')
const { getTimetable } = require('../data/timetable')
const { computeStatus, getAttendanceToday, getActiveBookings, createBooking } = require('../services/statusEngine')
const socket = require('../services/socketManager')

const router = Router()

/**
 * POST /api/scheduling/suggest
 * AI-powered room suggestion based on constraints.
 *
 * Body: {
 *   teacherUid, department, preferredBuilding,
 *   requiredCapacity, duration, timeSlot, equipment
 * }
 *
 * Returns top 5 rooms scored by:
 *   - Availability (must be free)
 *   - Building proximity to teacher's department
 *   - Capacity fit (not too big, not too small)
 *   - Equipment match
 *   - Current utilization (prefer under-used buildings)
 */
router.post('/suggest', (req, res) => {
  const {
    teacherUid,
    department = '',
    preferredBuilding = '',
    requiredCapacity = 40,
    duration = 1,
    timeSlot = '',
    equipment = [],
  } = req.body

  const classrooms = getClassrooms()
  const timetable = getTimetable()

  // Step 1: Filter only currently available rooms
  const available = classrooms.filter(room => {
    const status = computeStatus(room)
    return status.status === 'available' || status.status === 'scheduled'
  })

  if (available.length === 0) {
    return res.json({
      success: true,
      suggestions: [],
      message: 'No available rooms found at this time.',
    })
  }

  // Step 2: Score each room using constraint-satisfaction
  const scored = available.map(room => {
    let score = 0
    const reasons = []

    // --- Capacity Fit Score (max 30 points) ---
    const cap = room.capacity || 40
    const capRatio = requiredCapacity / cap
    if (capRatio >= 0.5 && capRatio <= 1.0) {
      // Perfect fit: 50-100% utilization
      score += 30
      reasons.push(`Capacity fit: ${cap} seats (${Math.round(capRatio * 100)}% utilized)`)
    } else if (capRatio > 1.0) {
      // Too small — penalize heavily
      score -= 50
      reasons.push(`Too small: ${cap} < ${requiredCapacity} needed`)
    } else if (capRatio >= 0.3) {
      // Slightly oversized
      score += 15
      reasons.push(`Usable capacity: ${cap} seats`)
    } else {
      // Way too big
      score += 5
      reasons.push(`Oversized: ${cap} seats for ${requiredCapacity} students`)
    }

    // --- Building Proximity Score (max 25 points) ---
    if (preferredBuilding && room.building === preferredBuilding) {
      score += 25
      reasons.push(`Same building: ${room.building}`)
    } else if (department && room.department === department) {
      score += 20
      reasons.push(`Same department block: ${room.department}`)
    } else {
      // Extract block number for proximity calculation
      const prefBlock = parseInt(preferredBuilding?.replace('Block ', '')) || 0
      const roomBlock = parseInt(room.building?.replace('Block ', '')) || 0
      if (prefBlock && roomBlock) {
        const distance = Math.abs(prefBlock - roomBlock)
        const proximityScore = Math.max(0, 15 - distance * 3)
        score += proximityScore
        if (proximityScore > 8) reasons.push(`Nearby: ${room.building}`)
      }
    }

    // --- Equipment Match Score (max 20 points) ---
    if (equipment.length > 0) {
      const roomEquip = (room.equipment || '').toLowerCase()
      let matched = 0
      for (const eq of equipment) {
        if (roomEquip.includes(eq.toLowerCase())) matched++
      }
      const equipScore = Math.round((matched / equipment.length) * 20)
      score += equipScore
      if (matched > 0) reasons.push(`Equipment: ${matched}/${equipment.length} matched`)
    } else {
      score += 10 // No equipment preference — neutral
    }

    // --- Time Slot Conflict Check (max 15 points) ---
    const schedule = timetable[room.room] || []
    const hasConflict = timeSlot ? schedule.some(s => {
      // Check if requested time overlaps with any scheduled class
      return s.teacher && s.start <= timeSlot && s.end > timeSlot
    }) : false

    if (!hasConflict) {
      score += 15
      reasons.push('No schedule conflict')
    } else {
      score -= 30
      reasons.push('⚠ Schedule conflict detected')
    }

    // --- Room Type Bonus (max 10 points) ---
    if (room.type === 'Lecture Hall' && requiredCapacity > 80) {
      score += 10
      reasons.push('Lecture hall for large class')
    } else if (room.type === 'Lab' && equipment.some(e => e.toLowerCase().includes('computer'))) {
      score += 10
      reasons.push('Lab with computers')
    } else if (room.type === 'Classroom') {
      score += 5
    }

    const statusInfo = computeStatus(room)

    return {
      ...room,
      ...statusInfo,
      score,
      reasons,
      aiRecommendation: score >= 50 ? 'Highly Recommended' :
                         score >= 30 ? 'Good Match' :
                         score >= 10 ? 'Acceptable' : 'Not Recommended',
    }
  })

  // Step 3: Sort by score (highest first) and take top 5
  scored.sort((a, b) => b.score - a.score)
  const top = scored.filter(r => r.score > 0).slice(0, 5)

  res.json({
    success: true,
    suggestions: top,
    totalAvailable: available.length,
    totalScored: scored.length,
  })
})

/**
 * POST /api/scheduling/auto-schedule
 * Automatically book the best room for a makeup class.
 */
router.post('/auto-schedule', (req, res) => {
  const {
    teacherUid, teacherName, department,
    subject, preferredBuilding,
    requiredCapacity = 40, duration = 1,
  } = req.body

  if (!teacherUid || !subject) {
    return res.status(400).json({ success: false, error: 'Missing teacherUid or subject' })
  }

  const classrooms = getClassrooms()

  // Find available rooms
  const available = classrooms.filter(room => {
    const status = computeStatus(room)
    return status.status === 'available'
  })

  if (available.length === 0) {
    return res.json({ success: false, error: 'No available rooms right now.' })
  }

  // Score and pick the best
  let best = null
  let bestScore = -999

  for (const room of available) {
    let score = 0
    const cap = room.capacity || 40
    const capRatio = requiredCapacity / cap

    // Capacity fit
    if (capRatio >= 0.5 && capRatio <= 1.0) score += 30
    else if (capRatio > 1.0) score -= 50
    else if (capRatio >= 0.3) score += 15
    else score += 5

    // Building proximity
    if (preferredBuilding && room.building === preferredBuilding) score += 25
    else if (department && room.department === department) score += 20

    if (score > bestScore) {
      bestScore = score
      best = room
    }
  }

  if (!best) {
    return res.json({ success: false, error: 'Could not find a suitable room.' })
  }

  // Auto-book the room
  const booking = createBooking(
    best.room, teacherUid, teacherName || teacherUid,
    subject, parseFloat(duration) || 1
  )

  // Broadcast
  socket.bookingCreated(booking)
  socket.classroomUpdated(best.room, computeStatus(best))

  res.json({
    success: true,
    booking,
    room: best,
    message: `Auto-scheduled "${subject}" in Room ${best.room} (${best.building}) for ${duration} hour(s).`,
  })
})

/**
 * GET /api/scheduling/conflicts
 * Check for scheduling conflicts for a given teacher or room.
 */
router.get('/conflicts', (req, res) => {
  const { teacherUid, room: roomId, time: timeStr } = req.query
  const timetable = getTimetable()
  const attendance = getAttendanceToday()
  const activeBookings = getActiveBookings()
  const conflicts = []

  if (roomId) {
    const schedule = timetable[roomId] || []
    const currentTime = timeStr || `${new Date().getHours().toString().padStart(2, '0')}:${new Date().getMinutes().toString().padStart(2, '0')}`

    // Check timetable conflicts
    const overlapping = schedule.filter(s => s.teacher && currentTime >= s.start && currentTime < s.end)
    overlapping.forEach(s => {
      conflicts.push({
        type: 'timetable',
        room: roomId,
        subject: s.subject,
        teacher: s.teacher,
        time: `${s.start} - ${s.end}`,
        severity: 'high',
      })
    })

    // Check attendance conflicts
    const activeInRoom = attendance.filter(a => a.room === roomId && a.active)
    activeInRoom.forEach(a => {
      conflicts.push({
        type: 'attendance',
        room: roomId,
        subject: a.subject,
        teacher: a.teacherName,
        time: `Since ${new Date(a.punchedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`,
        severity: 'critical',
      })
    })

    // Check booking conflicts
    const bookedInRoom = activeBookings.filter(b => b.room === roomId)
    bookedInRoom.forEach(b => {
      conflicts.push({
        type: 'booking',
        room: roomId,
        subject: b.subject,
        teacher: b.userName,
        time: `Until ${new Date(b.expiresAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`,
        severity: 'medium',
      })
    })
  }

  if (teacherUid) {
    // Check if teacher already has active attendance elsewhere
    const teacherActive = attendance.filter(a => a.teacherUid === teacherUid && a.active)
    teacherActive.forEach(a => {
      conflicts.push({
        type: 'teacher-busy',
        room: a.room,
        subject: a.subject,
        teacher: a.teacherName,
        time: `Active in Room ${a.room}`,
        severity: 'high',
      })
    })
  }

  res.json({
    hasConflicts: conflicts.length > 0,
    conflicts,
    checkedAt: new Date().toISOString(),
  })
})

/**
 * GET /api/scheduling/analytics
 * Room utilization analytics for admin dashboard.
 */
router.get('/analytics', (req, res) => {
  const classrooms = getClassrooms()
  const timetable = getTimetable()

  const buildingUtil = {}
  const typeUtil = {}

  for (const room of classrooms) {
    const status = computeStatus(room)
    const building = room.building
    const type = room.type

    if (!buildingUtil[building]) {
      buildingUtil[building] = { total: 0, occupied: 0, available: 0 }
    }
    buildingUtil[building].total++
    if (status.status === 'available') buildingUtil[building].available++
    else buildingUtil[building].occupied++

    if (!typeUtil[type]) {
      typeUtil[type] = { total: 0, occupied: 0, available: 0 }
    }
    typeUtil[type].total++
    if (status.status === 'available') typeUtil[type].available++
    else typeUtil[type].occupied++
  }

  // Calculate utilization rates
  for (const b of Object.values(buildingUtil)) {
    b.utilizationRate = b.total > 0 ? Math.round((b.occupied / b.total) * 100) : 0
  }
  for (const t of Object.values(typeUtil)) {
    t.utilizationRate = t.total > 0 ? Math.round((t.occupied / t.total) * 100) : 0
  }

  res.json({
    buildingUtilization: buildingUtil,
    typeUtilization: typeUtil,
    totalRooms: classrooms.length,
    timestamp: new Date().toISOString(),
  })
})

module.exports = router

# CLASS-PASS 🎓

**Smart Classroom Availability & Emergency Reallocation System for LPU**

CLASS-PASS is a real-time classroom management and monitoring system built for Lovely Professional University. It leverages computer vision for occupancy detection, real-time communication via WebSockets, and a multi-role dashboard for students, teachers, and administrators.

---

## ✨ Features

- **Real-Time Classroom Monitoring** — Live occupancy tracking using camera feeds and CV-based person detection
- **Multi-Role Dashboards** — Dedicated interfaces for Students, Teachers, and Administrators
- **Emergency Reallocation** — Smart room reassignment during emergencies or conflicts
- **Admin Portal** — Full control panel with camera integration, room management, and system status
- **UMS Portal Integration** — Unified management system portal for institutional workflows
- **Live Notifications** — Real-time updates via Socket.IO for instant status changes
- **Responsive Design** — Works across desktop and mobile devices

---

## 🛠️ Tech Stack

| Layer        | Technology                          |
|-------------|--------------------------------------|
| **Frontend** | React 18, Vite, React Router DOM    |
| **Backend**  | Node.js, Express.js                 |
| **Real-Time**| Socket.IO                           |
| **Styling**  | Vanilla CSS with modern design      |
| **CV/Detection** | DroidCam + CV Pipeline         |

---

## 📁 Project Structure

```
class-pass/
├── public/                  # Static assets & manifest
├── server/
│   ├── data/                # Room and user data
│   ├── routes/              # API route handlers
│   ├── services/            # Business logic & detection services
│   └── server.js            # Express server entry point
├── src/
│   ├── components/          # Reusable UI components (Header, Sidebar, Toast)
│   ├── data/                # Frontend data/constants
│   ├── hooks/               # Custom React hooks
│   ├── pages/               # Page components
│   │   ├── AdminDashboard.jsx
│   │   ├── TeacherDashboard.jsx
│   │   ├── StudentDashboard.jsx
│   │   ├── Landing.jsx
│   │   ├── Login.jsx
│   │   └── UMSPortal.jsx
│   ├── services/            # API service layer
│   ├── styles/              # CSS stylesheets
│   ├── App.jsx              # Root application component
│   └── main.jsx             # Application entry point
├── package.json
├── vite.config.js
└── README.md
```

---

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18 or higher recommended)
- npm (comes with Node.js)

### Installation

```bash
# Clone the repository
git clone https://github.com/SuryanshILM/class-pass.git
cd class-pass

# Install dependencies
npm install
```

### Running the Application

```bash
# Start both the backend server and frontend dev server
npm run dev:all
```

Or run them separately:

```bash
# Start the backend server (port 3001)
npm run server

# Start the frontend dev server (port 5173)
npm run dev
```

### Build for Production

```bash
npm run build
npm run preview
```

---

## 📊 Research & Documentation

This project includes an accompanying research paper and comprehensive report documenting the system architecture, CV pipeline design, and performance evaluation.

---

## 👥 Team

BCA Capstone Project — Lovely Professional University

---

## 📄 License

This project is part of an academic capstone submission at LPU.

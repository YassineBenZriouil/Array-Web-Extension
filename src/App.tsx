import { useMemo, useState } from 'react'
import './App.css'
import type { Job } from './types'
import { groupJobsByOrigin } from './utils'

// Mock Data
const MOCK_JOBS: Job[] = [
  {
    id: '1',
    title: 'Senior Frontend Engineer',
    company: 'TechCorp',
    origin: 'LinkedIn',
    url: 'https://linkedin.com/jobs/123',
    dateAdded: '2023-10-01'
  },
  {
    id: '2',
    title: 'Video Editor for Channel',
    company: 'CoolCreator',
    origin: 'Youtube',
    url: 'https://youtube.com/post/123',
    dateAdded: '2023-10-02'
  },
  {
    id: '3',
    title: 'React Developer',
    company: 'WebSolutions',
    origin: 'Indeed',
    url: 'https://indeed.com/viewjob?jk=123',
    dateAdded: '2023-10-03'
  },
  {
    id: '4',
    title: 'Thumbnail Designer',
    company: 'GamingStar',
    origin: 'Youtube',
    url: 'https://youtube.com/community/123',
    dateAdded: '2023-10-04'
  },
  {
    id: '5',
    title: 'Full Stack Engineer',
    company: 'StartupX',
    origin: 'LinkedIn',
    url: 'https://linkedin.com/jobs/456',
    dateAdded: '2023-10-05'
  }
];

function App() {
  const [jobs] = useState<Job[]>(MOCK_JOBS);

  const groupedJobs = useMemo(() => groupJobsByOrigin(jobs), [jobs]);

  return (
    <div className="app-container">
      <header className="header">
        <div className="logo">ARRAY</div>
        <div style={{ fontSize: '0.9rem', color: '#94A3B8' }}>Job Organizer</div>
      </header>

      <div className="groups-container">
        {Object.keys(groupedJobs).map(origin => (
          <div key={origin} className="group-section">
            <div className="group-header">
              <span className="group-title">{origin}</span>
              <span className="job-count">{groupedJobs[origin].length}</span>
            </div>
            <ul className="job-list">
              {groupedJobs[origin].map(job => (
                <li key={job.id} className="job-item">
                  <div>
                    <div className="job-title">{job.title}</div>
                    <div className="job-company">{job.company}</div>
                  </div>
                  <a href={job.url} target="_blank" rel="noopener noreferrer" className="job-link">
                    Apply
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}

export default App

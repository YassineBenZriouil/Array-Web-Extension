import type { Job, GroupedJobs } from './types';

export const groupJobsByOrigin = (jobs: Job[]): GroupedJobs => {
  return jobs.reduce((acc, job) => {
    const origin = job.origin || 'Unknown';
    if (!acc[origin]) {
      acc[origin] = [];
    }
    acc[origin].push(job);
    return acc;
  }, {} as GroupedJobs);
};

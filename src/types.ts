export interface Job {
  id: string;
  title: string;
  company: string;
  origin: string; // e.g., 'Youtube', 'LinkedIn', 'Indeed'
  url: string;
  dateAdded: string;
}

export interface GroupedJobs {
  [origin: string]: Job[];
}

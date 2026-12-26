import { privatePageRobots } from '@/lib/seo';
import '@/styles/look/admin.css';

export const metadata = {
  title: 'Admin | TrailVerse',
  robots: privatePageRobots,
};

export default function AdminLayout({ children }) {
  return children;
}

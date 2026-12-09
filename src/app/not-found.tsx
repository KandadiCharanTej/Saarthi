import Link from "next/link";

export default function NotFound() {
  return <div className="empty"><h1>Workspace unavailable</h1><p>This Saarthi workspace could not be found.</p><Link className="button button-primary" href="/">Return to Operations Overview</Link></div>;
}

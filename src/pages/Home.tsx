import { Link } from 'react-router-dom';

export default function Home() {
  return (
    <div className="flex flex-col items-center justify-center py-12 space-y-8">
      <h1 className="text-4xl font-extrabold text-ink text-center">
        Find the perfect name together.
      </h1>
      <p className="text-lg text-muted text-center max-w-xs">
        Swiping, matching, and AI spelling suggestions for your baby.
      </p>
      
      <div className="grid grid-cols-1 gap-4 w-full px-4">
        <Link to="/rate" className="bg-app-brand border border-control text-onbrand rounded-xl py-4 px-6 text-center font-semibold text-lg shadow-lg hover:bg-brandhover transition-colors">
          Start Swiping
        </Link>
        <Link to="/submit" className="bg-surface border border-line text-ink rounded-xl py-4 px-6 text-center font-semibold text-lg shadow-sm hover:bg-canvas transition-colors">
          Add Names Manually
        </Link>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useGroupApi } from '../context/GroupContext';
import { Sparkles, Loader2, PartyPopper } from 'lucide-react';
import { motion } from 'framer-motion';

type MatchRecord = {
  id: string;
  name: string;
  gender: string;
  createdBy?: string | null;
};

export default function Matches() {
  const API = useGroupApi();
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchMatches = async () => {
      try {
        const data = (await API.getMatches()) as MatchRecord[];
        setMatches(data);
      } catch (e) {
        console.error("Failed to fetch matches", e);
      } finally {
        setLoading(false);
      }
    };
    fetchMatches();
  }, [API]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-muted">
        <Loader2 className="animate-spin mb-4" size={32} />
        <p>Finding your matches...</p>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto">
      <div className="mb-8 text-center">
        <h1 className="text-3xl font-black text-ink flex items-center justify-center gap-2">
          <PartyPopper className="text-app-accent" />
          Matches
        </h1>
        <p className="text-muted mt-2">Names you and another group member like.</p>
      </div>

      {matches.length === 0 ? (
        <div className="text-center p-8 bg-canvas rounded-2xl border-2 border-dashed border-line">
          <Sparkles className="mx-auto text-muted mb-4" size={48} />
          <p className="text-muted font-medium">No matches yet.</p>
          <p className="text-sm text-muted mt-1">Keep voting to find the one!</p>
        </div>
      ) : (
        <div className="grid gap-3">
          {matches.map((match, i) => (
            <motion.div
              key={match.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
              className="bg-surface p-4 rounded-xl shadow-sm border border-line flex items-center justify-between group hover:shadow-md transition-shadow"
            >
              <div>
                <h3 className="text-xl font-bold text-ink">{match.name}</h3>
                <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider mt-1 ${match.gender === 'girl' ? 'bg-rosebg text-rose' :
                  match.gender === 'boy' ? 'bg-infobg text-info' :
                    'bg-warningbg text-app-warning'
                  }`}>
                  {match.gender}
                </span>
                {match.createdBy && (
                  <p className="text-xs text-muted mt-2 font-medium">
                    Suggested by {match.createdBy}
                  </p>
                )}
              </div>
              <div className="bg-gradient-to-r from-app-accent to-app-brand text-onbrand p-2 rounded-full opacity-0 group-hover:opacity-100 transition-opacity transform scale-75 group-hover:scale-100">
                <Sparkles size={16} />
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}

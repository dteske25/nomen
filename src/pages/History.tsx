import { useCallback, useEffect, useState } from 'react';
import { useGroupApi } from '../context/GroupContext';
import { motion } from 'framer-motion';
import { ArrowLeft, Check, X, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';

type VoteRecord = {
  nameId: string;
  vote: 'like' | 'dislike' | 'maybe';
  name: string;
  gender: string;
  createdAt: string;
};

export default function History() {
  const API = useGroupApi();
  const [votes, setVotes] = useState<VoteRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadVotes = useCallback(async () => {
    try {
      const data = await API.getVotes();
      if (Array.isArray(data)) {
        setVotes(data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [API]);

  useEffect(() => {
    loadVotes();
  }, [loadVotes]);

  const handleUpdateVote = async (nameId: string, newVote: 'like' | 'dislike' | 'maybe') => {
    // Optimistic update
    setVotes(prev => prev.map(v =>
      v.nameId === nameId ? { ...v, vote: newVote } : v
    ));

    try {
      await API.vote(nameId, newVote);
    } catch (e) {
      console.error(e);
      // Revert would be complex without deep copy or refetch, just refetch for now if error
      loadVotes();
    }
  };

  return (
    <div className="min-h-screen bg-canvas p-6 flex flex-col items-center pb-20">
      <div className="w-full max-w-md">
        <header className="flex items-center gap-4 mb-8">
          <Link to="/" className="p-2 bg-surface rounded-full shadow-sm hover:shadow-md transition-all text-muted">
            <ArrowLeft size={24} />
          </Link>
          <h1 className="text-2xl font-bold text-ink">Your Votes</h1>
        </header>

        {loading ? (
          <div className="text-center py-10 text-muted">Loading history...</div>
        ) : votes.length === 0 ? (
          <div className="text-center py-12 text-muted">
            <p>No votes yet.</p>
            <Link to="/rate" className="text-app-accent font-semibold mt-2 inline-block">Start rating names</Link>
          </div>
        ) : (
          <div className="space-y-4">
            {votes.map((vote, i) => (
              <motion.div
                key={vote.nameId}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                className="bg-surface p-4 rounded-xl shadow-sm border border-line flex items-center justify-between"
              >
                <div>
                  <h3 className="font-bold text-lg text-ink flex items-center gap-2">
                    {vote.name}
                    <span className={`text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wider ${vote.gender === 'girl' ? 'bg-rosebg text-rose' :
                        vote.gender === 'boy' ? 'bg-infobg text-info' :
                          'bg-warningbg text-app-warning'
                      }`}>
                      {vote.gender}
                    </span>
                  </h3>
                  <p className="text-xs text-muted">
                    {new Date(vote.createdAt).toLocaleDateString()}
                  </p>
                </div>

                <div className="flex gap-2">
                  {/* Dislike Loop */}
                  <button
                    onClick={() => handleUpdateVote(vote.nameId, 'dislike')}
                    className={`p-2 rounded-full transition-colors ${vote.vote === 'dislike'
                        ? 'bg-app-brand text-onbrand shadow-md'
                        : 'bg-canvas text-muted hover:bg-hover'
                      }`}
                  >
                    <X size={16} strokeWidth={3} />
                  </button>
                  {/* Maybe Loop */}
                  <button
                    onClick={() => handleUpdateVote(vote.nameId, 'maybe')}
                    className={`p-2 rounded-full transition-colors ${vote.vote === 'maybe'
                        ? 'bg-warningfill text-onbrand shadow-md'
                        : 'bg-canvas text-muted hover:bg-hover'
                      }`}
                  >
                    <Clock size={16} strokeWidth={3} />
                  </button>
                  {/* Like Loop */}
                  <button
                    onClick={() => handleUpdateVote(vote.nameId, 'like')}
                    className={`p-2 rounded-full transition-colors ${vote.vote === 'like'
                        ? 'bg-successfill text-onbrand shadow-md'
                        : 'bg-canvas text-muted hover:bg-hover'
                      }`}
                  >
                    <Check size={16} strokeWidth={3} />
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

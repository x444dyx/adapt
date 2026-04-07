import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { RefreshCw, Play, RotateCcw } from 'lucide-react';
import { fetchTopScores, submitScore, type LeaderboardEntry } from './lib/leaderboard';

type GameState = 'START' | 'PLAYING' | 'GAMEOVER';
type ShapeType = 'circle' | 'square' | 'triangle' | 'cross' | 'diamond';
type RuleType = 'IS_SHAPE' | 'IS_NOT_SHAPE' | 'MATCH_PREVIOUS' | 'DIFFERENT_PREVIOUS';

interface Rule {
  type: RuleType;
  targetShape?: ShapeType;
  text: string;
}

const SHAPES: ShapeType[] = ['circle', 'square', 'triangle', 'cross', 'diamond'];
const INITIAL_TIMER = 60.0;
const TIMER_INCREMENT = 5.0;
const TIMER_DECREMENT_WRONG = 2.0;
const MIN_SHAPE_DURATION = 500;
const MAX_SHAPE_DURATION = 900;
const RULE_SWITCH_INTERVAL = 4;

const ShapeIcon = ({ type, className }: { type: ShapeType; className?: string }) => {
  switch (type) {
    case 'circle':
      return <svg viewBox="0 0 100 100" className={className}><circle cx="50" cy="50" r="40" fill="none" stroke="currentColor" strokeWidth="2" /></svg>;
    case 'square':
      return <svg viewBox="0 0 100 100" className={className}><rect x="15" y="15" width="70" height="70" fill="none" stroke="currentColor" strokeWidth="2" /></svg>;
    case 'triangle':
      return <svg viewBox="0 0 100 100" className={className}><path d="M50 15 L85 80 L15 80 Z" fill="none" stroke="currentColor" strokeWidth="2" /></svg>;
    case 'cross':
      return <svg viewBox="0 0 100 100" className={className}><path d="M20 50 L80 50 M50 20 L50 80" fill="none" stroke="currentColor" strokeWidth="2" /></svg>;
    case 'diamond':
      return <svg viewBox="0 0 100 100" className={className}><path d="M50 15 L85 50 L50 85 L15 50 Z" fill="none" stroke="currentColor" strokeWidth="2" /></svg>;
    default:
      return null;
  }
};

export default function App() {
  const [gameState, setGameState] = useState<GameState>('START');
  const [score, setScore] = useState(0);
  const [timer, setTimer] = useState(INITIAL_TIMER);
  const [currentRule, setCurrentRule] = useState<Rule | null>(null);
  const [currentShape, setCurrentShape] = useState<ShapeType | null>(null);
  const [previousShape, setPreviousShape] = useState<ShapeType | null>(null);
  const [consecutiveCorrect, setConsecutiveCorrect] = useState(0);
  const [feedback, setFeedback] = useState<'correct' | 'wrong' | 'correct-passive' | null>(null);
  const [highScore, setHighScore] = useState(() => {
    const saved = localStorage.getItem('adapt_highscore');
    return saved ? parseInt(saved, 10) : 0;
  });

  // Leaderboard state
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [playerName, setPlayerName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const timerRef = useRef<number | null>(null);
  const shapeTimeoutRef = useRef<number | null>(null);
  const hasActedRef = useRef<boolean>(false);
  const currentRuleRef = useRef<Rule | null>(null);
  const previousShapeRef = useRef<ShapeType | null>(null);
  const scoreRef = useRef<number>(0);

  // Keep refs in sync
  useEffect(() => { currentRuleRef.current = currentRule; }, [currentRule]);
  useEffect(() => { previousShapeRef.current = previousShape; }, [previousShape]);
  useEffect(() => { scoreRef.current = score; }, [score]);

  const loadLeaderboard = useCallback(async () => {
    setLeaderboardLoading(true);
    try {
      const data = await fetchTopScores();
      setLeaderboard(data);
    } catch {
      // silently fail
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  const checkRule = (shape: ShapeType, rule: Rule, prev: ShapeType | null): boolean => {
    switch (rule.type) {
      case 'IS_SHAPE': return shape === rule.targetShape;
      case 'IS_NOT_SHAPE': return shape !== rule.targetShape;
      case 'MATCH_PREVIOUS': return prev !== null && shape === prev;
      case 'DIFFERENT_PREVIOUS': return prev !== null && shape !== prev;
      default: return false;
    }
  };

  const generateRule = useCallback((prevRuleType?: RuleType): Rule => {
    const types: RuleType[] = ['IS_SHAPE', 'IS_NOT_SHAPE', 'MATCH_PREVIOUS', 'DIFFERENT_PREVIOUS'];
    const availableTypes = prevRuleType ? types.filter(t => t !== prevRuleType) : types;
    const type = availableTypes[Math.floor(Math.random() * availableTypes.length)];
    let targetShape: ShapeType | undefined;
    let text = '';
    switch (type) {
      case 'IS_SHAPE':
        targetShape = SHAPES[Math.floor(Math.random() * SHAPES.length)];
        text = `Tap if ${targetShape}`;
        break;
      case 'IS_NOT_SHAPE':
        targetShape = SHAPES[Math.floor(Math.random() * SHAPES.length)];
        text = `Tap if NOT ${targetShape}`;
        break;
      case 'MATCH_PREVIOUS':
        text = 'Tap if matches previous';
        break;
      case 'DIFFERENT_PREVIOUS':
        text = 'Tap if different from previous';
        break;
    }
    return { type, targetShape, text };
  }, []);

  const handleCorrect = useCallback((isTap: boolean) => {
    setScore(s => s + 1);
    setTimer(t => Math.min(INITIAL_TIMER, t + TIMER_INCREMENT));
    setConsecutiveCorrect(c => c + 1);
    setFeedback(isTap ? 'correct' : 'correct-passive');
    setTimeout(() => setFeedback(null), 200);
  }, []);

  const handleWrong = useCallback(() => {
    setTimer(t => t - TIMER_DECREMENT_WRONG);
    setFeedback('wrong');
    setTimeout(() => setFeedback(null), 200);
    setConsecutiveCorrect(0);
  }, []);

  const spawnShape = useCallback(() => {
    const rule = currentRuleRef.current;
    const prev = previousShapeRef.current;
    const currentScore = scoreRef.current;

    let newShape: ShapeType;
    if (rule && Math.random() < 0.4) {
      const satisfying = SHAPES.filter(s => checkRule(s, rule, prev));
      newShape = satisfying.length > 0
        ? satisfying[Math.floor(Math.random() * satisfying.length)]
        : SHAPES[Math.floor(Math.random() * SHAPES.length)];
    } else {
      newShape = SHAPES[Math.floor(Math.random() * SHAPES.length)];
    }

    setCurrentShape(newShape);
    hasActedRef.current = false;

    const duration = Math.max(MIN_SHAPE_DURATION, MAX_SHAPE_DURATION - (currentScore * 5));

    if (shapeTimeoutRef.current) clearTimeout(shapeTimeoutRef.current);

    shapeTimeoutRef.current = window.setTimeout(() => {
      if (!hasActedRef.current && currentRuleRef.current) {
        const shouldHaveTapped = checkRule(newShape, currentRuleRef.current, previousShapeRef.current);
        if (shouldHaveTapped) {
          handleWrong();
        } else {
          handleCorrect(false);
        }
      }
      setPreviousShape(newShape);
      previousShapeRef.current = newShape;
      setCurrentShape(null);
      setTimeout(spawnShape, 150);
    }, duration);
  }, [handleCorrect, handleWrong]);

  const handleTap = () => {
    if (gameState !== 'PLAYING' || !currentShape || !currentRuleRef.current || hasActedRef.current) return;
    hasActedRef.current = true;
    const isCorrect = checkRule(currentShape, currentRuleRef.current, previousShapeRef.current);
    if (isCorrect) handleCorrect(true);
    else handleWrong();
  };

  const startGame = () => {
    if (shapeTimeoutRef.current) clearTimeout(shapeTimeoutRef.current);
    setScore(0);
    scoreRef.current = 0;
    setTimer(INITIAL_TIMER);
    setConsecutiveCorrect(0);
    setPreviousShape(null);
    previousShapeRef.current = null;
    setCurrentShape(null);
    setSubmitted(false);
    setPlayerName('');
    setSubmitError('');
    const firstRule = generateRule();
    setCurrentRule(firstRule);
    currentRuleRef.current = firstRule;
    setGameState('PLAYING');
    setTimeout(spawnShape, 300);
  };

  const endGame = useCallback(() => {
    setGameState('GAMEOVER');
    setCurrentShape(null);
    if (shapeTimeoutRef.current) clearTimeout(shapeTimeoutRef.current);
  }, []);

  const handleSubmitScore = async () => {
    if (!playerName.trim() || score === 0) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      await submitScore(playerName.trim(), score);
      setSubmitted(true);
      await loadLeaderboard();
    } catch {
      setSubmitError('Failed to submit. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // Timer countdown
  useEffect(() => {
    if (gameState === 'PLAYING') {
      timerRef.current = window.setInterval(() => {
        setTimer(t => {
          const next = t - 0.05;
          if (next <= 0) { endGame(); return 0; }
          return next;
        });
      }, 50);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [gameState, endGame]);

  // Rule switching
  useEffect(() => {
    if (consecutiveCorrect >= RULE_SWITCH_INTERVAL) {
      setConsecutiveCorrect(0);
      setCurrentRule(prev => {
        const newRule = generateRule(prev?.type);
        currentRuleRef.current = newRule;
        return newRule;
      });
    }
  }, [consecutiveCorrect, generateRule]);

  // Load leaderboard + update high score on game over
  useEffect(() => {
    if (gameState === 'GAMEOVER') {
      if (score > highScore) {
        setHighScore(score);
        localStorage.setItem('adapt_highscore', score.toString());
      }
      loadLeaderboard();
    }
  }, [gameState]);

  useEffect(() => {
    return () => {
      if (shapeTimeoutRef.current) clearTimeout(shapeTimeoutRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  return (
    <div
      className="min-h-screen bg-black text-white font-sans select-none overflow-x-hidden"
      onPointerDown={gameState === 'PLAYING' ? handleTap : undefined}
    >
      {/* Background dot grid */}
      <div
        className="fixed inset-0 pointer-events-none opacity-[0.03]"
        style={{ backgroundImage: 'radial-gradient(circle, white 1px, transparent 1px)', backgroundSize: '40px 40px' }}
      />

      {/* HUD */}
      <AnimatePresence>
        {gameState === 'PLAYING' && (
          <>
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="fixed top-8 left-8 text-xl font-light tracking-widest z-10 pointer-events-none"
            >
              {score.toString().padStart(3, '0')}
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="fixed top-8 right-8 text-xl font-mono z-10 pointer-events-none"
            >
              {timer.toFixed(1)}s
            </motion.div>
            <motion.div
              key={currentRule?.text}
              initial={{ opacity: 0, y: -10, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="fixed top-20 left-1/2 -translate-x-1/2 text-sm uppercase tracking-[0.4em] text-white/60 text-center w-full px-4 font-medium z-10 pointer-events-none"
            >
              {currentRule?.text}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait">

        {/* START */}
        {gameState === 'START' && (
          <motion.div
            key="start"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex flex-col items-center justify-center min-h-screen gap-6"
          >
            <h1 className="text-6xl font-light tracking-[0.5em] mb-8 uppercase">Adapt</h1>
            <button
              onClick={(e) => { e.stopPropagation(); startGame(); }}
              className="group flex flex-col items-center gap-4 cursor-pointer"
            >
              <div className="w-16 h-16 rounded-full border border-white/20 flex items-center justify-center group-hover:border-white transition-colors">
                <Play className="w-6 h-6 fill-white" />
              </div>
              <span className="text-xs uppercase tracking-[0.3em] text-white/40 group-hover:text-white transition-colors">Tap to Start</span>
            </button>
            {highScore > 0 && (
              <div className="text-white/20 text-[10px] uppercase tracking-widest mt-4">Best: {highScore}</div>
            )}
          </motion.div>
        )}

        {/* PLAYING */}
        {gameState === 'PLAYING' && (
          <motion.div
            key="playing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex items-center justify-center min-h-screen"
          >
            <div className="relative w-64 h-64 flex items-center justify-center">
              <AnimatePresence mode="wait">
                {currentShape && (
                  <motion.div
                    key={currentShape}
                    initial={{ scale: 0.8, opacity: 0, filter: 'blur(8px)' }}
                    animate={{ scale: 1, opacity: 1, filter: 'blur(0px)' }}
                    exit={{ scale: 0.9, opacity: 0, filter: 'blur(8px)' }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="w-32 h-32 text-white"
                  >
                    <ShapeIcon type={currentShape} />
                  </motion.div>
                )}
              </AnimatePresence>
              <AnimatePresence>
                {feedback && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: feedback === 'correct-passive' ? 0.05 : 0.2 }}
                    exit={{ opacity: 0 }}
                    className={`absolute inset-0 rounded-full blur-3xl ${feedback === 'wrong' ? 'bg-red-500' : 'bg-white'}`}
                  />
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}

        {/* GAME OVER */}
        {gameState === 'GAMEOVER' && (
          <motion.div
            key="gameover"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="min-h-screen px-6 py-16 flex flex-col items-center"
          >
            {/* Score */}
            <div className="flex flex-col items-center mb-2 mt-8">
              <span className="text-[10px] uppercase tracking-[0.5em] text-white/20 mb-2">Game Over</span>
              <span className="text-8xl font-light tracking-tighter leading-none">{score}</span>
              <span className="text-white/20 text-xs uppercase tracking-widest mt-3">Points</span>
            </div>

            {/* Best */}
            <div className="flex flex-col items-center mb-8">
              <span className="text-[10px] uppercase tracking-widest text-white/20">Best</span>
              <span className="text-2xl font-light">{highScore}</span>
              {score === highScore && score > 0 && (
                <span className="text-white/40 text-[10px] uppercase tracking-[0.3em] mt-1">New Personal Best</span>
              )}
            </div>

            {/* Submit */}
            {score > 0 && (
              <div className="w-full max-w-sm mb-8">
                {!submitted ? (
                  <div className="flex flex-col items-center gap-3">
                    <span className="text-[10px] uppercase tracking-widest text-white/20">Submit Your Score</span>
                    <div className="flex w-full gap-2">
                      <input
                        type="text"
                        placeholder="Your name"
                        maxLength={20}
                        value={playerName}
                        onChange={e => setPlayerName(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleSubmitScore()}
                        className="flex-1 bg-white/5 border border-white/10 rounded-full px-5 py-3 text-sm text-white placeholder-white/20 outline-none focus:border-white/30 transition-colors"
                      />
                      <button
                        onClick={handleSubmitScore}
                        disabled={!playerName.trim() || submitting}
                        className="px-6 py-3 bg-white text-black rounded-full text-sm font-medium transition-all active:scale-95 hover:bg-white/90 disabled:opacity-30 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        {submitting ? '...' : 'Submit'}
                      </button>
                    </div>
                    {submitError && <p className="text-red-400 text-[10px]">{submitError}</p>}
                  </div>
                ) : (
                  <div className="text-center text-white/40 text-[10px] uppercase tracking-[0.3em]">
                    Score submitted ✓
                  </div>
                )}
              </div>
            )}

            {/* Leaderboard */}
            <div className="w-full max-w-sm mb-8">
              <div className="flex justify-between items-center mb-3">
                <span className="text-[10px] uppercase tracking-[0.3em] text-white/20">Global Top 100</span>
                <span className="text-[10px] uppercase tracking-[0.3em] text-white/20">Name / Score</span>
              </div>
              <div className="bg-white/[0.03] border border-white/5 rounded-2xl overflow-hidden">
                {leaderboardLoading ? (
                  <div className="flex items-center justify-center py-10">
                    <span className="text-white/20 text-[10px] uppercase tracking-widest">Loading...</span>
                  </div>
                ) : leaderboard.length === 0 ? (
                  <div className="flex items-center justify-center py-10">
                    <span className="text-white/20 text-[10px] uppercase tracking-widest">No scores yet</span>
                  </div>
                ) : (
                  <div className="divide-y divide-white/5">
                    {leaderboard.map((entry, index) => (
                      <div key={entry.id} className="flex items-center justify-between px-5 py-3">
                        <div className="flex items-center gap-4">
                          <span className={`text-[11px] tabular-nums w-5 ${
                            index === 0 ? 'text-yellow-400/80' :
                            index === 1 ? 'text-white/50' :
                            index === 2 ? 'text-orange-400/60' :
                            'text-white/20'
                          }`}>#{index + 1}</span>
                          <span className="text-sm font-light truncate max-w-[160px]">{entry.name}</span>
                        </div>
                        <span className="text-sm tabular-nums font-light">{entry.score}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Retry */}
            <button
              onClick={(e) => { e.stopPropagation(); startGame(); }}
              className="flex items-center gap-3 px-10 py-4 bg-white text-black rounded-full transition-all active:scale-95 font-medium mb-8"
            >
              <RotateCcw size={16} />
              Retry
            </button>

          </motion.div>
        )}

      </AnimatePresence>

      {/* Footer */}
      <footer className="fixed bottom-6 left-0 right-0 text-center text-white/5 text-[9px] uppercase tracking-[0.6em] pointer-events-none z-10">
        Arcade Series 06
      </footer>
    </div>
  );
}

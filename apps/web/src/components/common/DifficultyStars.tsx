import { Star } from 'lucide-react';

interface DifficultyStarsProps {
  difficulty: number;
  size: number;
}

/** One star per level of difficulty of a zone, five at most. */
export function DifficultyStars({ difficulty, size }: DifficultyStarsProps) {
  const stars = Math.min(difficulty, 5);
  return (
    <>
      <span className="sr-only">{stars} of 5 stars</span>
      {Array.from({ length: stars }, (_, index) => (
        <Star key={index} size={size} fill="var(--rpg-gold)" color="var(--rpg-gold)" />
      ))}
    </>
  );
}

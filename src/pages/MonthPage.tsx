import { useNavigate } from 'react-router-dom';
import { CategoryGrid } from './year/CategoryGrid';

export function MonthPage() {
  const navigate = useNavigate();

  return (
    <CategoryGrid
      goToVisionBoard={() => navigate('/week')}
    />
  );
}

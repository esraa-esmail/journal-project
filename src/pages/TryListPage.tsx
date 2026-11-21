import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';

export function TryListPage() {
  return <EmptyState title="What would you love to try?" description="Places, recipes, books, skills, and new experiences will live here." action={<Button>Add an idea</Button>} />;
}

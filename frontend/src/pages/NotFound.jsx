import { PackageX } from 'lucide-react';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import Seo from '../components/ui/Seo';

export default function NotFound() {
  return (
    <>
      <Seo title="Page not found" noindex />
      <EmptyState heading="h1" icon={PackageX} title="Page not found" text="The page you’re looking for has moved or no longer exists.">
        <Button to="/">Back to home</Button>
        <Button to="/shop" variant="outline">Shop products</Button>
      </EmptyState>
    </>
  );
}

import ComingSoonPanel from '../components/ui/ComingSoonPanel';

export default function ComingSoonPage(props) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-3xl items-center py-8">
      <ComingSoonPanel {...props} />
    </div>
  );
}

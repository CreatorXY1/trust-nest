import Avatar from '../../components/ui/Avatar';

// Visual demo component for Avatar - not a test, just for manual verification
export default function AvatarDemo() {
    return (
        <div className="p-8 space-y-8 bg-navy-900 min-h-screen">
            <h1 className="text-2xl font-bold text-slate-text">Avatar Component Demo</h1>

            {/* Size Variants */}
            <section className="space-y-4">
                <h2 className="text-xl text-slate-text">Size Variants</h2>
                <div className="flex items-center gap-4">
                    <Avatar alt="John Doe" size="sm" />
                    <Avatar alt="John Doe" size="md" />
                    <Avatar alt="John Doe" size="lg" />
                </div>
            </section>

            {/* With Images */}
            <section className="space-y-4">
                <h2 className="text-xl text-slate-text">With Images</h2>
                <div className="flex items-center gap-4">
                    <Avatar
                        src="https://i.pravatar.cc/150?img=1"
                        alt="User One"
                        size="sm"
                    />
                    <Avatar
                        src="https://i.pravatar.cc/150?img=2"
                        alt="User Two"
                        size="md"
                    />
                    <Avatar
                        src="https://i.pravatar.cc/150?img=3"
                        alt="User Three"
                        size="lg"
                    />
                </div>
            </section>

            {/* Fallback Initials */}
            <section className="space-y-4">
                <h2 className="text-xl text-slate-text">Fallback Initials</h2>
                <div className="flex items-center gap-4">
                    <Avatar alt="Jane Smith" size="md" />
                    <Avatar alt="Bob Johnson" size="md" />
                    <Avatar alt="Madonna" size="md" />
                    <Avatar alt="" size="md" />
                </div>
            </section>

            {/* Error Handling */}
            <section className="space-y-4">
                <h2 className="text-xl text-slate-text">Error Handling (Invalid URLs)</h2>
                <div className="flex items-center gap-4">
                    <Avatar src="invalid-url" alt="Error Test" size="md" />
                    <Avatar src="" alt="Empty URL" size="md" />
                </div>
            </section>

            {/* Special Cases */}
            <section className="space-y-4">
                <h2 className="text-xl text-slate-text">Special Cases</h2>
                <div className="flex items-center gap-4">
                    <Avatar alt="O'Brien" size="md" />
                    <Avatar alt="José García" size="md" />
                    <Avatar alt="X" size="md" />
                    <Avatar alt="   " size="md" />
                </div>
            </section>
        </div>
    );
}

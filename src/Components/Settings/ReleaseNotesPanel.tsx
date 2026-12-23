import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Download, CheckCircle2, MessageCircleQuestion, ChevronRight, CheckCircle, MoreHorizontal } from 'lucide-react';
import { type ReleaseNoteTypes, ReleaseNotes } from '../../Data/Release';
import { useServiceWorker } from '../../Hooks/useServiceWorker';
import { useAuthStore } from '../../stores/useAuthStore';
import { useFeatureVotesStore } from '../../stores/useFeatureVotesStore';
import { useNavigationStore } from '../../stores/useNavigationStore';
import { UserGuideAnchorsById } from '../../Data/UserGuide';
import { SectionCard, SectionHeader } from '@/Components/primitives/Section'
import { MetaBadge } from '@/Components/primitives/MetaBadge'
import { ListItemRow } from '@/Components/primitives/ListItemRow'
import { PaneSurface } from '@/Components/primitives/PaneCard'
import { SettingsPage, SettingsColumn } from './SettingsPage'

type NoteType = ReleaseNoteTypes['type'];

const NOTE_GROUPS: { label: string; types: NoteType[] }[] = [
    { label: 'Bug', types: ['bug'] },
    { label: 'Update', types: ['added', 'changed'] },
    { label: 'Started', types: ['started'] },
    { label: 'Planned', types: ['planned'] },
];

const versionParts = (version: string) => version.split('.').map((part) => parseInt(part, 10) || 0);

const byVersionDesc = (a: string, b: string) => {
    const pa = versionParts(a);
    const pb = versionParts(b);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const diff = (pb[i] ?? 0) - (pa[i] ?? 0);
        if (diff !== 0) return diff;
    }
    return 0;
};

const ReleaseNoteVideo = ({ name }: { name: string }) => {
    const base = `${import.meta.env.BASE_URL}howTo/${name}`;
    return (
        <div className="px-4 pb-3">
            <video
                className="w-full aspect-video rounded-xl bg-black"
                src={`${base}.mp4`}
                poster={`${base}.jpg`}
                preload="none"
                controls
                playsInline
                aria-label="Feature clip"
            />
        </div>
    );
};

const ReleaseNoteItem = ({ note, onOpenGuide }: { note: ReleaseNoteTypes; onOpenGuide: (sectionId: string) => void }) => {
    const hasSection = !!note.sectionId && !!UserGuideAnchorsById[note.sectionId];

    return (
        <div className="border-t border-primary/6 first:border-t-0">
            {hasSection ? (
                <button
                    onClick={() => onOpenGuide(note.sectionId!)}
                    className="w-full flex items-center gap-3 px-4 py-3 text-left active:bg-primary/5 transition-colors"
                >
                    <div className="flex-1 min-w-0">
                        <p className="text-sm text-primary">{note.text}</p>
                        <span className="mt-1 block text-[9pt] font-semibold text-themeblue2">Read more</span>
                    </div>
                    <ChevronRight size={16} className="text-tertiary shrink-0" />
                </button>
            ) : (
                <div className="px-4 py-3">
                    <p className="text-sm text-primary">{note.text}</p>
                </div>
            )}
            {note.video && <ReleaseNoteVideo name={note.video} />}
        </div>
    );
};

const VersionNotesPane = ({ version, notes, onClose }: {
    version: string | null;
    notes: ReleaseNoteTypes[];
    onClose: () => void;
}) => {
    const openUserGuideDrawer = useNavigationStore((s) => s.setShowUserGuideDrawer);
    const openGuide = (sectionId: string) => {
        onClose();
        openUserGuideDrawer(true, sectionId);
    };

    const groups = NOTE_GROUPS
        .map((group) => ({ label: group.label, notes: notes.filter((note) => group.types.includes(note.type)) }))
        .filter((group) => group.notes.length > 0);

    const date = notes.find((note) => note.date)?.date;

    return (
        <PaneSurface
            isOpen={!!version}
            onClose={onClose}
            title={version ? `Version ${version}` : ''}
            subtitle={date}
            width={360}
        >
            <div className="pb-2">
                {groups.map((group) => (
                    <div key={group.label}>
                        <div className="px-4 pt-4 pb-1.5">
                            <MetaBadge>{group.label}</MetaBadge>
                        </div>
                        <div>
                            {group.notes.map((note, noteIndex) => (
                                <ReleaseNoteItem key={`${group.label}-${noteIndex}`} note={note} onOpenGuide={openGuide} />
                            ))}
                        </div>
                    </div>
                ))}
            </div>
        </PaneSurface>
    );
};

const VersionStatusCard = () => {
    const { updateAvailable, skipWaiting, checkForUpdate, isUpdating, appVersion } = useServiceWorker();
    const [checking, setChecking] = useState(false);
    const [justChecked, setJustChecked] = useState(false);

    const handleCheck = () => {
        setChecking(true);
        setJustChecked(false);
        checkForUpdate();
        setTimeout(() => {
            setChecking(false);
            setJustChecked(true);
            setTimeout(() => setJustChecked(false), 3000);
        }, 1500);
    };

    return (
        <SectionCard>
            <div className="px-4 py-3.5 flex items-center gap-3">
                <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${updateAvailable ? 'bg-themeblue2/15' : 'bg-themegreen/15'}`}>
                    {updateAvailable
                        ? <Download size={16} className="text-themeblue2" />
                        : <CheckCircle2 size={16} className="text-themegreen" />
                    }
                </div>
                <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-primary">
                        {updateAvailable ? 'Update available' : 'Up to date'}
                    </p>
                    <p className="text-[9pt] text-tertiary mt-0.5">
                        Current version: {appVersion}
                    </p>
                </div>
                {updateAvailable ? (
                    <button
                        onClick={skipWaiting}
                        disabled={isUpdating}
                        className="px-3 py-1.5 rounded-xl text-[9pt] font-semibold text-white bg-themeblue3 active:scale-95 transition-all disabled:opacity-60 flex items-center gap-1.5"
                    >
                        {isUpdating
                            ? <><Download size={11} className="animate-pulse" /> Installing…</>
                            : <><Download size={11} /> Install</>
                        }
                    </button>
                ) : (
                    <button
                        onClick={handleCheck}
                        disabled={checking}
                        className="w-8 h-8 rounded-full flex items-center justify-center bg-tertiary/10 active:scale-95 transition-all disabled:opacity-60"
                        aria-label="Check for updates"
                    >
                        <RefreshCw size={15} className={`${justChecked ? 'text-themegreen' : 'text-tertiary'} ${checking ? 'animate-pulse' : ''}`} />
                    </button>
                )}
            </div>
        </SectionCard>
    );
};

interface ReleaseNotesPanelProps {
    onOpenFeatureVotes?: () => void;
}

const FeatureVotesCard = ({ onOpen }: { onOpen: () => void }) => {
    const userId = useAuthStore((s) => s.user?.id);
    const isAuthenticated = useAuthStore((s) => !!s.user);
    const activeCycle = useFeatureVotesStore((s) => s.activeCycle);
    const userVote = useFeatureVotesStore((s) => s.userVote);
    const hydrate = useFeatureVotesStore((s) => s.hydrate);

    useEffect(() => {
        if (!isAuthenticated || !userId) return;
        hydrate(userId);
    }, [isAuthenticated, userId, hydrate]);

    if (!isAuthenticated || !activeCycle) return null;

    const hasVoted = !!userVote;

    return (
        <div>
            <SectionHeader>Up next — your vote</SectionHeader>
            <SectionCard onClick={onOpen}>
                <div className="px-4 py-3.5 flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${hasVoted ? 'bg-themegreen/15' : 'bg-themeblue2/15'}`}>
                        {hasVoted
                            ? <CheckCircle size={16} className="text-themegreen" />
                            : <MessageCircleQuestion size={16} className="text-themeblue2" />}
                    </div>
                    <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-primary truncate">{activeCycle.title}</p>
                        <p className="text-[9pt] text-tertiary mt-0.5">
                            {hasVoted ? 'You\'ve voted — tap to change or see standings' : 'Help decide what ships next'}
                        </p>
                    </div>
                    {!hasVoted && (
                        <span className="w-2 h-2 rounded-full bg-themeredred shrink-0" aria-label="Unvoted" />
                    )}
                    <ChevronRight size={16} className="text-tertiary shrink-0" />
                </div>
            </SectionCard>
        </div>
    );
};

export const ReleaseNotesPanel = ({ onOpenFeatureVotes }: ReleaseNotesPanelProps = {}) => {
    const isSupervisor = useAuthStore((s) => s.isSupervisorRole);
    const [openVersion, setOpenVersion] = useState<string | null>(null);

    const groupedNotes = useMemo(() => {
        const visibleNotes = ReleaseNotes.filter((note) => (note.tier === 'supervisor' ? isSupervisor : true));
        return visibleNotes.reduce<Record<string, ReleaseNoteTypes[]>>((acc, note) => {
            if (!acc[note.version]) acc[note.version] = [];
            acc[note.version].push(note);
            return acc;
        }, {});
    }, [isSupervisor]);

    const versions = useMemo(() => Object.keys(groupedNotes).sort(byVersionDesc), [groupedNotes]);

    return (
        <SettingsPage className="h-full">
            <SettingsColumn>
                <div className="order-1">
                    <SectionHeader>App Version</SectionHeader>
                    <VersionStatusCard />
                </div>
                {onOpenFeatureVotes && (
                    <div className="order-2 empty:hidden">
                        <FeatureVotesCard onOpen={onOpenFeatureVotes} />
                    </div>
                )}
            </SettingsColumn>
            <SettingsColumn>
                <div className="order-3">
                    <SectionHeader>Release notes</SectionHeader>
                    <SectionCard>
                        {versions.map((version, versionIndex) => (
                            <ListItemRow
                                key={version}
                                onClick={() => setOpenVersion(version)}
                                className="px-4 py-3.5 border-t border-primary/6 first:border-t-0 active:bg-primary/5 transition-colors"
                                center={
                                    <>
                                        <p className="text-sm font-medium text-primary">Version {version}</p>
                                        {groupedNotes[version].find((note) => note.date)?.date && (
                                            <p className="text-[9pt] text-tertiary mt-0.5">
                                                {groupedNotes[version].find((note) => note.date)?.date}
                                            </p>
                                        )}
                                    </>
                                }
                                right={
                                    <div className="flex items-center gap-2 shrink-0">
                                        {versionIndex === 0 && <MetaBadge tone="accent">Latest</MetaBadge>}
                                        <MoreHorizontal size={18} className="text-tertiary" />
                                    </div>
                                }
                            />
                        ))}
                    </SectionCard>
                </div>
            </SettingsColumn>
            <VersionNotesPane
                version={openVersion}
                notes={openVersion ? groupedNotes[openVersion] ?? [] : []}
                onClose={() => setOpenVersion(null)}
            />
        </SettingsPage>
    );
};

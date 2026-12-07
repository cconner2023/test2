
import type { GuideIconName } from '../Components/UserGuide/guideIcons';

export interface GuideButton {
    icon: GuideIconName;
    variant?: 'default' | 'danger' | 'success';
    label?: string;
}

export type GuideButtonRef = GuideIconName | GuideButton;

export type GuideInline = string | Array<string | { btn: GuideButtonRef }>;

export interface GuideHotkey {
    action: string;
    label: string;
}

export type GuideBlock =
    | { kind: 'p'; text: GuideInline }
    | { kind: 'sub'; text: string }
    | { kind: 'list'; items: GuideInline[] }
    | { kind: 'steps'; items: GuideInline[] }
    | { kind: 'note'; text: GuideInline }
    | { kind: 'hotkeys'; items: GuideHotkey[] }
    | { kind: 'image'; src: string; srcMobile?: string; alt: string; caption?: string; side?: 'left' | 'right' };

export interface GuideSubsection {
    id: string;
    title: string;
    blocks: GuideBlock[];
}

export interface GuideSection {
    id: string;
    title: string;
    summary: string;
    tier?: 'medic' | 'supervisor' | 'provider';
    blocks?: GuideBlock[];
    subsections?: GuideSubsection[];
}

export interface GuideChapter {
    id: string;
    label: string;
    sections: GuideSection[];
}

export const USER_GUIDE_VERSION = '2.9.1';

export const UserGuide: GuideChapter[] = [
    {
        id: 'getting-started',
        label: 'Getting started',
        sections: [
            {
                id: 'the-basics',
                title: 'The basics',
                summary: 'What the app does, how offline works, how to install it, and where things are.',
                blocks: [
                    { kind: 'p', text: 'An offline-first app for triage, training, messaging, navigation, and property.' },
                ],
                subsections: [
                    {
                        id: 'working-offline',
                        title: 'Working offline',
                        blocks: [
                            { kind: 'p', text: 'Everything you create, edit, or delete is encrypted, queued on the device, and sent when you reconnect. You do not lose work going dark. Encounter documentation is the exception: it stays on the device.' },
                            { kind: 'p', text: 'Settings → Local Storage shows what is cached and whether it has synced.' },
                            { kind: 'note', text: 'We build frequently and remove bugs as we find them. Development team is composed of one PA.' },
                            { kind: 'note', text: 'An "Update Available" card appears when a new version is ready. Install it.' },
                        ],
                    },
                    {
                        id: 'installing',
                        title: 'How to install',
                        blocks: [
                            { kind: 'p', text: 'Everything works in a browser. Installing adds a home-screen icon, launches faster, and is more reliable offline.' },
                            { kind: 'sub', text: 'iPhone / iPad' },
                            { kind: 'steps', items: [
                                'Open the app in Safari.',
                                'Tap Share, then "Add to Home Screen".',
                                'Tap Add.',
                                'Open the app from its new home-screen icon.',
                            ] },
                            { kind: 'sub', text: 'Android / desktop' },
                            { kind: 'steps', items: [
                                'Open the app in Chrome or Edge.',
                                'Tap Install when prompted.',
                                'No prompt: use the install icon in the address bar (desktop), or "Install app" / "Add to Home screen" in the browser menu (Android).',
                            ] },
                        ],
                    },
                    {
                        id: 'getting-around',
                        title: 'Getting around',
                        blocks: [
                            { kind: 'sub', text: 'On a phone' },
                            { kind: 'steps', items: [
                                'Tap the menu button at the top left. The menu slides in from the left.',
                                'Tap a destination. It opens as a panel sliding up from the bottom.',
                            ] },
                            { kind: 'p', text: 'You can also drag in from the left edge to open the menu, and tap the shrunken card on the right to close it.' },
                            { kind: 'sub', text: 'On a computer' },
                            { kind: 'p', text: 'A narrow icon rail sits down the left side. Hover an icon for its name and keyboard shortcut; tap your avatar at the top to widen the rail into labels. Tapping the row of an open tool closes it again.' },
                            { kind: 'p', text: 'Back, Search, Import, and Messages are in the top bar rather than the rail.' },
                            { kind: 'sub', text: 'What is in the menu' },
                            { kind: 'list', items: [
                                'Blank Note, ADTMC, and TC3: the clinical tools.',
                                'Messages, Training, Calendar, Property Book, Map Overlay, and Tracking Board.',
                                'Import Note, and Admin if your account has it.',
                                'My Notes: anything you saved on this device.',
                                ['User Guide and ', { btn: 'settings' }, ' Settings, pinned at the bottom, then Log out.'],
                            ] },
                            { kind: 'note', text: 'Long-press a row to Pin, Unpin, Move Up, Move Down, or Hide it. Hidden rows collapse into a single row that counts them and restores them when tapped. User Guide and Settings cannot be hidden.' },
                            { kind: 'note', text: 'A red dot on the menu button or on Settings means something needs your attention. A red number on Messages is your unread count.' },
                            { kind: 'note', text: 'The foot of the menu shows Connected or Offline, and the version you are running.' },
                        ],
                    },
                ],
            },
            {
                id: 'desktop-shortcuts',
                title: 'Desktop keyboard shortcuts',
                summary: 'Ctrl+Alt letter keys jump between tools. Esc backs out one level. Each row here is also a button.',
                blocks: [
                    { kind: 'p', text: 'Desktop only. On a phone or tablet, tap the row instead.' },
                    { kind: 'sub', text: 'Jump to a tool' },
                    { kind: 'p', text: 'Hold Ctrl and Alt, then press the letter. Or tap the row. Only the tools your account can open are listed.' },
                    { kind: 'hotkeys', items: [
                        { action: 'calendar', label: 'Calendar' },
                        { action: 'messages', label: 'Messages' },
                        { action: 'property', label: 'Property Book' },
                        { action: 'knowledgebase', label: 'Training' },
                        { action: 'tc3', label: 'TC3' },
                        { action: 'mapOverlay', label: 'Map Overlay' },
                        { action: 'import', label: 'Import Note' },
                        { action: 'provider', label: 'Blank Note' },
                        { action: 'admin', label: 'Admin' },
                        { action: 'settings', label: 'Settings' },
                        { action: 'userGuide', label: 'User Guide' },
                    ] },
                    { kind: 'sub', text: 'Backing out' },
                    { kind: 'p', text: 'Esc closes the open tool or menu and moves you back one layer. It is not a home button: press it again to keep backing out.' },
                    { kind: 'note', text: 'Shortcuts are ignored while you are typing in a text field.' },
                ],
            },
            {
                id: 'accounts-roles',
                title: 'Account structure',
                summary: 'Clusters, roles, your profile, password and email changes, deleting your account.',
                blocks: [
                    { kind: 'p', text: 'Your account belongs to a cluster: the team you share a schedule, messages, and property book with. Nearby clusters are associated automatically when yours is created, and they appear in your messaging.' },
                    { kind: 'sub', text: 'Roles' },
                    { kind: 'list', items: [
                        'Medic: everyone has it. Unlocks the clinical tools.',
                        'Supervisor: personnel, readiness, certifications, appointment templates, on-call roster.',
                        'Provider: note authoring, including importing a medic\'s note to review, edit, and sign.',
                    ] },
                    { kind: 'note', text: 'There is no self-registration. A supervisor adds you. See "Adding people to your cluster". Guests can open the app but only reach TC3, the knowledge base, and ADTMC.' },
                ],
                subsections: [
                    {
                        id: 'your-profile',
                        title: 'Your profile',
                        blocks: [
                            { kind: 'p', text: 'Tap your name card at the top of Settings. It shows your photo, name, credential, cluster, user ID, and a QR code others scan to start a conversation with you.' },
                            { kind: 'list', items: [
                                'Tap Edit Photo to set an avatar.',
                                ['Use the card\'s menu ', { btn: 'more-horizontal' }, ' for Copy user ID, Share ID QR, or Request profile change.'],
                                'Your certifications are not here. They live on the Library stop in Training. See "Certifications".',
                            ] },
                            { kind: 'note', text: 'Name, rank, and role changes go through your supervisor. Request profile change submits the edit for them to apply.' },
                        ],
                    },
                    {
                        id: 'account-actions',
                        title: 'Managing your account',
                        blocks: [
                            { kind: 'p', text: 'The account actions are at the bottom of your profile.' },
                            { kind: 'list', items: [
                                'Reset Password: set a new password. Locked out instead? Reset from the login screen. See "Password recovery".',
                                'Email: change the email address on your account.',
                                'Sign Out: signs this device out. From your primary device it signs out every linked device. Your conversations are backed up and restored at next login.',
                            ] },
                            { kind: 'sub', text: 'Deleting your account' },
                            { kind: 'p', text: 'Delete Account removes your account and all its server-side data.' },
                            { kind: 'steps', items: [
                                'Tap Delete Account.',
                                'Confirm the warning.',
                                'Enter your passcode if you have one set.',
                            ] },
                            { kind: 'note', text: 'Deletion is immediate and permanent. There is no recovery. To leave this device only, Sign Out instead.' },
                        ],
                    },
                ],
            },
            {
                id: 'security',
                title: 'Security',
                summary: 'Recover a forgotten password, lock the app behind a PIN or Face / Touch, link a second device.',
                blocks: [
                    { kind: 'p', text: 'Most of these are under Settings → Security.' },
                ],
                subsections: [
                    {
                        id: 'password-recovery',
                        title: 'Password recovery',
                        blocks: [
                            { kind: 'p', text: 'Reset it yourself from the login screen. No supervisor needed.' },
                            { kind: 'steps', items: [
                                'On the login screen, tap "Forgot password?" and enter your email.',
                                'Open the reset link we email you. It is single-use and expires in 24 hours.',
                                'Set a new password of at least 12 characters.',
                            ] },
                            { kind: 'note', text: 'Open the reset link on the device you normally use. Your data is encrypted to that device. Resetting on a new device signs you in fresh and cannot recover data that only existed on the old one.' },
                        ],
                    },
                    {
                        id: 'app-security',
                        title: 'App lock & unlocking',
                        blocks: [
                            { kind: 'image', src: 'app-security.png', srcMobile: 'app-security-mobile.png', alt: 'Security settings', caption: 'Settings → Security.', side: 'right' },
                            { kind: 'p', text: 'App Lock puts a screen lock in front of the app.' },
                            { kind: 'steps', items: [
                                'Open Settings → Security.',
                                'Turn on App Lock. It asks for an unlock when you reopen the app and after inactivity.',
                                'Optional: set a PIN to use as your unlock code instead of your password.',
                                'Optional: turn on Face / Touch to unlock with device biometrics.',
                            ] },
                            { kind: 'note', text: 'Biometric unlock requires App Lock. Face / Touch is independent of the PIN.' },
                        ],
                    },
                    {
                        id: 'linked-devices',
                        title: 'Linked devices',
                        blocks: [
                            { kind: 'image', src: 'linked-devices.png', srcMobile: 'linked-devices-mobile.png', alt: 'Linked devices QR', caption: 'Scanning to link a device.', side: 'left' },
                            { kind: 'p', text: 'Sign in on another device without retyping your password. You need a device that is already signed in.' },
                            { kind: 'steps', items: [
                                'On the new device, open the login screen and choose to link a device. It shows a QR code.',
                                'On your signed-in device, open Settings → Linked Devices and scan that code.',
                                'The new device signs in and your information is recovered.',
                            ] },
                        ],
                    },
                ],
            },
        ],
    },
    {
        id: 'supervisors',
        label: 'For supervisors',
        sections: [
            {
                id: 'team-readiness',
                title: 'Team readiness',
                summary: 'The Training drawer: library, training coverage, algorithms, and certs, scoped to one soldier or a whole cluster.',
                tier: 'supervisor',
                blocks: [
                    { kind: 'image', src: 'team-readiness.png', srcMobile: 'team-readiness-mobile.png', alt: 'Team readiness view', caption: 'The Training drawer.', side: 'left' },
                    { kind: 'p', text: 'Open Training from the side navigation (on a computer, Ctrl+Alt+K). The bar across the bottom switches between four stops.' },
                    { kind: 'list', items: [
                        'Library: the knowledge base. Everyone has this one.',
                        'Training: ICTL subject-area coverage.',
                        'Algorithms: which algorithms each person has trained.',
                        'Certs: certifications and compliance.',
                    ] },
                    { kind: 'note', text: 'The last three need the supervisor role. Without it you see "Supervisor stops are locked" and keep the library.' },
                    { kind: 'sub', text: 'Pick who you are looking at' },
                    { kind: 'steps', items: [
                        'On a computer, use the personnel list down the left rail. On a phone, tap the Personnel pill.',
                        'Search by name in Search personnel.',
                        'Tap a person. The whole drawer re-scopes to them and the breadcrumb grows.',
                        'Or scope to a group by tapping its band: your cluster, HQ / Unassigned, a sub-unit, or one under Subordinate Clusters.',
                    ] },
                    { kind: 'note', text: 'The list runs worst readiness first. Training-exempt people sink to the bottom. A loan reads "Loaned in", "Loaned in from <cluster>", or "Loaned out" under the name.' },
                    { kind: 'note', text: 'Any bar below 50% is red.' },
                    { kind: 'sub', text: 'Work a gap' },
                    { kind: 'steps', items: [
                        'On the Training stop, tap a subject area. Rows read passed / total, or a percentage when you are scoped above one soldier.',
                        'Tap a task for its roster, sorted NO GO first, then untested, then GO.',
                        'Open a roster row\'s menu: Evaluate and Assign Task on a task, Evaluate and Schedule Training on an algorithm.',
                        'Evaluate walks the Standards and Performance Steps, taking GO or NO GO on each, plus Supervisor notes.',
                        'Tap Submit evaluation.',
                    ] },
                    { kind: 'note', text: 'A task marked Not testable cannot be evaluated.' },
                    { kind: 'note', text: 'Assign Task and Schedule Training write a calendar event and close the drawer. The event is titled after the task or the algorithm.' },
                    { kind: 'note', text: ['The header ', { btn: 'more-horizontal' }, ' menu holds Reference, Export completions, Evaluate, Schedule Training, Assign Task, and Export certifications.'] },
                    { kind: 'sub', text: 'Your own readiness' },
                    { kind: 'p', text: 'The Library stop carries your own readiness: your training, algorithms, and certs, read-only.' },
                ],
            },
            {
                id: 'clinic-management',
                title: 'Managing your cluster',
                summary: 'Add people, set roles, build sub-units, associate clusters, authorize outside contact.',
                tier: 'supervisor',
                blocks: [
                    { kind: 'image', src: 'clinic-management.png', srcMobile: 'clinic-management-mobile.png', alt: 'Cluster settings', caption: 'Cluster management.', side: 'right' },
                    { kind: 'p', text: 'Everything below happens in the cluster panel.' },
                    { kind: 'steps', items: [
                        'Open Settings → Clusters.',
                        'Tap your cluster ("Manage cluster and personnel").',
                    ] },
                ],
                subsections: [
                    {
                        id: 'cluster-add-members',
                        title: 'Adding people to your cluster',
                        blocks: [
                            { kind: 'p', text: 'There is no self-registration. You add people by email: an existing account is attached to your cluster, and if there is no account you create it.' },
                            { kind: 'steps', items: [
                                'In the Users section, tap Add member.',
                                'Type the person\'s email and tap Add.',
                                'An existing account is added immediately.',
                                'No account: the card becomes a New user form. Set Password (12+ characters), First / Last / MI, Credential, Component, Rank, and UIC. Toggle Supervisor or Provider if needed. Tap Create & add.',
                            ] },
                            { kind: 'note', text: 'Everyone gets the Medic role. Adding someone who belongs to another cluster reassigns them to yours.' },
                            { kind: 'note', text: 'The cluster invite code and QR are for associating with other clusters, not for adding individuals.' },
                        ],
                    },
                    {
                        id: 'cluster-personnel',
                        title: 'Managing personnel & roles',
                        blocks: [
                            { kind: 'steps', items: [
                                'In the Users list, tap a member to open their card.',
                                ['Tap Edit ', { btn: 'pencil' }, ' to change their email, Component, Rank, Roles (Supervisor / Provider; Medic is always implied), and Section, then Save.'],
                                'Reset password sets a new password immediately. The user is not notified.',
                                'Remove takes them off the cluster ("Remove from cluster?"). Swiping the row left does the same.',
                            ] },
                            { kind: 'note', text: 'Build platoons and squads under the Sub-units section (Add sub-unit). Deleting a sub-unit moves its members to HQ / Unassigned.' },
                        ],
                    },
                    {
                        id: 'cluster-associate',
                        title: 'Associating with other clusters',
                        blocks: [
                            { kind: 'p', text: 'Associating clusters lets you message and loan people between them. Each cluster has a rotating invite code and QR on its main card.' },
                            { kind: 'steps', items: [
                                'To share your invite, use the cluster card\'s menu → Copy invite code or Share QR image.',
                                'To link another cluster, tap Associate a cluster, enter their invite code or scan / upload their QR, then tap Associate.',
                                'To remove a link, swipe it or use Disassociate.',
                            ] },
                        ],
                    },
                ],
            },
            {
                id: 'soldier-loaning',
                title: 'Loaning soldiers between clusters',
                summary: 'Assign a primary cluster and transfer people across associated clusters.',
                tier: 'supervisor',
                blocks: [
                    { kind: 'image', src: 'soldier-loaning.png', srcMobile: 'soldier-loaning-mobile.png', alt: 'Loaning a soldier', caption: 'Transferring across clusters.', side: 'left' },
                    { kind: 'p', text: 'A loan lends a soldier to an associated cluster without changing their home cluster. The actions are on the member\'s card.' },
                    { kind: 'steps', items: [
                        'Open the member\'s card and tap Loans (up to 4).',
                        'Toggle the associated clusters they are loaned to, or add one by cluster code.',
                        'Transfer changes a soldier\'s home cluster. It ends every active loan.',
                        'On a loaned-in soldier, the remove action reads End loan and sends them back to their home cluster.',
                    ] },
                    { kind: 'note', text: 'If you are loaned to other clusters yourself, use the Switch cluster / "Operating as" control on the cluster card to manage each cluster\'s schedule and personnel in turn.' },
                ],
            },
            {
                id: 'tracking-sharing',
                title: 'Sharing the Tracking Board',
                summary: 'Send your stations to specific clusters, and receive theirs.',
                tier: 'supervisor',
                blocks: [
                    { kind: 'p', text: ['A Tracking Board stays inside its cluster until supervisors link it. Sharing is off by default and set one cluster at a time. Open the board settings with the ', { btn: 'settings' }, ' gear.'] },
                    {
                        kind: 'list', items: [
                            'Send stations to: turn on each cluster that should get your stations. You can pick your parent cluster, the clusters under you, and your sibling clusters.',
                            'Receive stations from: a cluster shows here once it sends to you. Turn it on to accept.',
                        ]
                    },
                    { kind: 'p', text: 'A link needs both sides: one cluster sends, the other receives. The receiving cluster then sees those stations on its board, and on its map as a view-only overlay it turns on from the overlay list. The sending cluster\'s map does not change.' },
                    {
                        kind: 'list', items: [
                            'Patients are shared upward only, over a live link to the parent cluster. A parent cluster sees patients checked in below it; a lower cluster does not see its parent\'s patients. To reach more than one echelon up, every link in the chain must be on.',
                            'Stations reach a newly linked cluster once a member of the cluster that owns them opens the board.',
                        ]
                    },
                ],
            },
        ],
    },
    {
        id: 'providers',
        label: 'For providers',
        sections: [
            {
                id: 'provider-sign',
                title: 'Reviewing & signing',
                summary: 'Providers import a medic note, edit, and sign.',
                tier: 'provider',
                blocks: [
                    { kind: 'image', src: 'provider-sign.png', srcMobile: 'provider-sign-mobile.png', alt: 'Provider review and sign', caption: 'Reviewing a medic note.', side: 'left' },
                    { kind: 'p', text: 'Decrypt a medic\'s note, add your assessment and edits, sign it.' },
                    { kind: 'steps', items: [
                        'Open the Provider drawer and tap Import Medic Note.',
                        'Paste or scan the encoded note, then tap Decode.',
                        'The medic\'s note shows read-only under each section: HPI, Physical Exam, Assessment, Plan. Type your additions in each box. Apply a template if you use one.',
                        ['Tap ', { btn: 'chevron-right' }, ' Next to reach Note Output. Your signature is appended.'],
                        'Copy the note text, Export SF600 PDF, or copy the encoded note or barcode to hand off or paste into the EHR.',
                    ] },
                ],
            },
        ],
    },
    {
        id: 'triage',
        label: 'Triage & documentation',
        sections: [
            {
                id: 'triage-algorithms',
                title: 'ADTMC',
                summary: 'MEDCOM PAM 40-7-21 sick-call decision trees.',
                blocks: [
                    { kind: 'image', src: 'adtmc.png', srcMobile: 'adtmc-mobile.png', alt: 'ADTMC algorithm question card', caption: 'Working an algorithm.', side: 'right' },
                    { kind: 'p', text: 'ADTMC sick-call decision trees. Pick the presenting symptom, answer the questions, get a disposition.' },
                    { kind: 'steps', items: [
                        'Open a symptom category and choose the complaint.',
                        'Work the question cards top to bottom.',
                        'Choice cards take an option. Action Required cards take Performed (green check) or Deferred / Not Indicated (red X). Screening Tool cards open a scored screener.',
                        ['When the disposition card appears, tap the ', { btn: 'chevron-right' }, ' Continue chevron to open the note builder.'],
                    ] },
                    { kind: 'note', text: 'The symptom screen also links General Information, Differentials, and MEDCOM / STP training.' },
                ],
            },
            {
                id: 'screeners',
                title: 'Screeners',
                summary: 'Standard screening instruments, scored for you.',
                blocks: [
                    { kind: 'image', src: 'screeners.png', srcMobile: 'screeners-mobile.png', alt: 'A screener', caption: 'A scored screener.', side: 'left' },
                    { kind: 'p', text: 'Screening instruments are built in and scored as you go.' },
                    { kind: 'steps', items: [
                        'On a Screening Tool card, tap Start Screening.',
                        'Answer each question. A running Score and interpretation sit at the top.',
                        'Tap Complete Screening. The card reads Completed with the score and carries into the note.',
                    ] },
                    { kind: 'list', items: [
                        'GAD-7 and PHQ-2 / PHQ-9 for anxiety and depression.',
                        'MACE 2 for concussion screening.',
                        'AUDIT-C for alcohol use.',
                    ] },
                    { kind: 'note', text: 'PHQ-2 extends to PHQ-9 on its own when it needs to.' },
                    { kind: 'note', text: 'You can open any screener from the knowledge base to read it. The score only reaches an encounter when you launch the screener from an algorithm card.' },
                ],
            },
            {
                id: 'knowledge-base',
                title: 'Knowledge base & medications',
                summary: 'Reference for medications, guidelines, screeners, and calculators.',
                blocks: [
                    { kind: 'image', src: 'knowledge-base.png', srcMobile: 'knowledge-base-mobile.png', alt: 'Knowledge base', caption: 'The knowledge base.', side: 'right' },
                    { kind: 'p', text: 'Holds medications, training references (STP 8-68W13), the screening tools, the calculators (Conversions, Burn Assessment, Heat Category), and the 9-Line MEDEVAC report.' },
                    { kind: 'steps', items: [
                        'Open Training and use the Search field, or tap a category group.',
                        'For a drug, tap Medications, then search or tap it to open its detail.',
                        ['To keep one handy, tap ', { btn: 'pin' }, ' Pin in the header. It goes to your Pinned list.'],
                    ] },
                ],
            },
            {
                id: 'writing-notes',
                title: 'Writing a note',
                summary: 'Assemble a documentation note from the encounter.',
                blocks: [
                    { kind: 'image', src: 'note-builder.png', srcMobile: 'note-builder-mobile.png', alt: 'Note builder', caption: 'Assembling a note.', side: 'left' },
                    { kind: 'p', text: 'The algorithm path seeds the history, exam, and plan. You fill in the rest. Write Note holds the section cards; Full Note is the assembled result.' },
                    { kind: 'steps', items: [
                        'Fill the section cards.',
                        ['Tap ', { btn: 'chevron-right' }, ' Next. If there is decision-making content, choose Include DM or Exclude DM.'],
                        ['On Full Note, tap ', { btn: { icon: 'check', label: 'Done' } }, ' Done for the finish menu: Save to My Notes, Log training, the PDF exports, Share note as image, and Edit in Blank Note.'],
                    ] },
                    { kind: 'sub', text: 'The sections' },
                    { kind: 'list', items: [
                        'History of Present Illness: tap Add HPI.',
                        'Physical Exam: each body-system block toggles Normal / Abnormal. Pick findings, and "(specify…)" for detail. A Vital Signs block is included.',
                        'Differential Diagnosis: build it from the suggestions or type your own. The assessment itself comes from the ADTMC algorithm.',
                        'Plan: order-set blocks for Meds, Lab, Radiology, Referral, Instructions, and Follow-up.',
                    ] },
                ],
            },
            {
                id: 'my-notes',
                title: 'My Notes',
                summary: 'Save up to five notes on this device, reopen them, update them, delete them.',
                blocks: [
                    { kind: 'p', text: 'My Notes keeps finished notes on this device. Five per account, and they do not sync anywhere.' },
                    { kind: 'sub', text: 'Save one' },
                    { kind: 'steps', items: [
                        ['On the Full Note page, tap ', { btn: { icon: 'check', label: 'Done' } }, ' Done.'],
                        'Tap Save to My Notes.',
                    ] },
                    { kind: 'p', text: 'A Blank Note or an imported note works the same way from its Finish button. A TC3 card has no menu: its button reads Save to My Notes directly.' },
                    { kind: 'sub', text: 'Reopen one' },
                    { kind: 'steps', items: [
                        'Open the menu and scroll to My Notes.',
                        'Tap a note to open it at Full Note.',
                        ['Or use the row\'s ', { btn: 'more-horizontal' }, ' menu: View opens Full Note, Edit opens Write Note so you can change it.'],
                    ] },
                    { kind: 'sub', text: 'Update one' },
                    { kind: 'steps', items: [
                        'Reopen the note with Edit.',
                        'Make your changes and go to Full Note.',
                        ['Tap ', { btn: { icon: 'check', label: 'Done' } }, ' Done. The save row now reads Update My Notes.'],
                    ] },
                    { kind: 'note', text: 'Updating writes over the same note and does not use a second slot.' },
                    { kind: 'sub', text: 'Delete one' },
                    { kind: 'p', text: ['Use the row\'s ', { btn: 'more-horizontal' }, ' menu → Delete. There is no confirmation: it goes immediately.'] },
                    { kind: 'note', text: 'At five notes the save row reads "Save (replaces oldest)". Saving drops your oldest note without asking.' },
                    { kind: 'note', text: 'Each row shows the symptom, the disposition, and when you saved it. Only the encoded note is stored, never the note text.' },
                    { kind: 'note', text: 'My Notes is also a Mission Overview widget, showing your three most recent. It is off by default. Turn it on at Settings → Mission Overview.' },
                ],
            },
            {
                id: 'app-content',
                title: 'Customizing your note content',
                summary: 'Build order sets, autotext, and provider templates under Settings → App Content.',
                blocks: [
                    { kind: 'p', text: 'Set up what the Plan section and autotext offer, and routine documentation becomes a tap instead of retyping. Open Settings → App Content.' },
                    { kind: 'sub', text: 'Plan: order tags & order sets' },
                    { kind: 'p', text: 'An order set is a group of Meds, Lab, Radiology, Referral, Instructions, and Follow-up orders that drops into a Plan as one block. Tags organize them.' },
                    { kind: 'sub', text: 'Text Templates' },
                    { kind: 'p', text: 'Define a short trigger and the full text it stands for. Typing the trigger in a note expands it.' },
                    { kind: 'sub', text: 'Provider Templates' },
                    { kind: 'p', text: 'A provider can save a note skeleton built from their shortcuts, then apply it while reviewing and signing.' },
                    { kind: 'note', text: 'If you are loaned to other clusters, Template sources picks which clusters\' text templates and order sets mix into your notes. Your own blocks are always included.' },
                ],
            },
            {
                id: 'sharing-notes',
                title: 'Sharing & importing a note',
                summary: 'Export as SF 600 / DD 689, a data matrix, or encoded text; import by barcode.',
                blocks: [
                    { kind: 'image', src: 'note-export.png', srcMobile: 'note-export-mobile.png', alt: 'Note export options', caption: 'Export options for a note.', side: 'right' },
                    { kind: 'p', text: 'A finished note gives you an encoded string, a data-matrix barcode, and the plain text. None of it is stored on the server, so it moves device to device with you.' },
                    { kind: 'sub', text: 'Export it' },
                    { kind: 'steps', items: [
                        'From the Note Preview: Copy note text, or Export SF600 PDF.',
                        'From the Encoded Note: Copy encoded text, Share note as image, or Export DD689 PDF.',
                        'Either PDF opens a Patient Identification card first. Fill it in and the sheet is built.',
                    ] },
                    { kind: 'note', text: 'The DD689 fills the name, DoD ID, and grade blocks, stamps today\'s date, and takes profile limitations (printed beside the data matrix) and your drawn signature. Nothing you type there is saved.' },
                    { kind: 'sub', text: 'Import it on the other device' },
                    { kind: 'steps', items: [
                        'Open the import bar.',
                        'Scan barcode, Upload image, or paste the code.',
                        'Tap Decode and keep working on it.',
                    ] },
                    { kind: 'note', text: 'Or copy the plain text and paste it straight into the EHR.' },
                ],
            },
        ],
    },
    {
        id: 'field-care',
        label: 'Trauma & field care',
        sections: [
            {
                id: 'tc3',
                title: 'TC3 cards',
                summary: 'Manage vitals and treatment across time for prolonged care.',
                blocks: [
                    { kind: 'image', src: 'tc3-card.png', srcMobile: 'tc3-card-mobile.png', alt: 'TC3 card', caption: 'A TC3 card.', side: 'right' },
                    { kind: 'p', text: 'A TC3 card tracks treatment across time, for prolonged field care. It is one scrolling column you fill top to bottom.' },
                    { kind: 'steps', items: [
                        'Open TC3 and tap Add casualty details. Fill Casualty Information: EVAC priority, name, battle roster number, sex, blood type, unit, allergies.',
                        'Tap Add mechanism, then every mechanism that applies: GSW, Blast, Burn, Fall, MVC, IED, and more. Other lets you describe it.',
                        'Tap the body diagram to place injury, treatment, and IV/IO markers.',
                        'Add interventions under MARCH (Hemorrhage, Airway, Breathing, Circulation), including meds, fluids, and blood products from the quick-add chips.',
                        'Record vitals as timestamped entries. They build the trend over the length of care.',
                        'Tap Export Note & Barcode to hand the card off.',
                    ] },
                    { kind: 'note', text: 'To tie a card to a point on the map, use a waypoint\'s "Link active casualty card".' },
                    { kind: 'note', text: 'The Heat Category calculator is in the knowledge base if you need WBGT guidance alongside a card.' },
                ],
                subsections: [
                    {
                        id: 'tc3-card-detail',
                        title: 'Running multiple casualties',
                        blocks: [
                            { kind: 'p', text: 'The Casualties roster in the TC3 header keeps each card separate, so you can move between them during a MASCAL.' },
                            { kind: 'list', items: [
                                'Tap New casualty for another card. Each row reads "Casualty N · Name".',
                                'A row\'s menu offers View note, Reset card, and Discard.',
                                'Export all hands off the whole queue at once.',
                            ] },
                        ],
                    },
                ],
            },
            {
                id: 'tracking-board',
                title: 'Tracking Board',
                summary: 'Follow patients by BRN from check-in through your stations to Complete.',
                blocks: [
                    { kind: 'image', src: 'tracking-board.png', srcMobile: 'tracking-board-mobile.png', alt: 'Tracking Board', caption: 'The Tracking Board.', side: 'right' },
                    { kind: 'p', text: 'The Tracking Board follows patients by Battle Roster Number through your unit medical system. Open Tracking Board from the side navigation.' },
                    { kind: 'sub', text: 'Add a casualty' },
                    {
                        kind: 'steps', items: [
                            ['Tap the ', { btn: 'plus' }, ' add button in the header.'],
                            'Enter the BRN and, if useful, add a comment.',
                            ['Tap the ', { btn: 'check' }, ' check button to add the casualty to the board.'],
                        ]
                    },
                    { kind: 'sub', text: 'Move a casualty' },
                    {
                        kind: 'steps', items: [
                            ['Open the card and tap the ', { btn: 'more-horizontal' }, ' (More) menu, or long-press the card (right-click on desktop).'],
                            'Choose Move to…, then pick a station.',
                        ]
                    },
                    { kind: 'note', text: 'On a phone you can swipe a card for the same options. The swipe options are configurable in the board settings.' },
                    { kind: 'sub', text: 'Drag a casualty (desktop grid)' },
                    {
                        kind: 'steps', items: [
                            'Drag the tinted cell that marks where the casualty is now.',
                            'Drop it in another column to move them there.',
                            'Drop it on a station column heading instead to send them en route to that station.',
                        ]
                    },
                    { kind: 'note', text: 'A dragged move holds for a few seconds behind an Undo option on the casualty before it is written. Tap anywhere else to accept it, or drop the casualty back where they started to cancel.' },
                    { kind: 'note', text: 'The board is end-to-end encrypted and built to work across units in the field.' },
                ],
                subsections: [
                    {
                        id: 'tracking-stations',
                        title: 'Setting up stations',
                        blocks: [
                            { kind: 'p', text: 'Stations are map features. Pending and Completed come as standard; everything between them is your own AXP or CCP layout.' },
                            {
                                kind: 'steps', items: [
                                    'On any map, add a feature where the station is, or use one you already have.',
                                    'Edit the feature and turn on Add to tracking board. Its name becomes the station name.',
                                    'The station appears on your board. Stations from a cluster that sends to you appear once you receive from it.',
                                ]
                            },
                            { kind: 'note', text: 'Rename or remove a station on the map. Only the cluster that owns it can do that. Removing a station sends the casualties who were at it back to Pending.' },
                        ],
                    },
                    {
                        id: 'tracking-en-route',
                        title: 'Sending a casualty en route',
                        blocks: [
                            { kind: 'p', text: 'Use Send to… when a casualty has left one station and not reached the next. The card reads en route while they stay at their current station on the board.' },
                            {
                                kind: 'list', items: [
                                    'Send to… marks the casualty en route to a station.',
                                    'Redirect to… changes the destination while they are en route.',
                                    'Arrived moves them into the destination station.',
                                    'Cancel en route clears the marker and leaves them where they are.',
                                ]
                            },
                        ],
                    },
                    {
                        id: 'tracking-entries',
                        title: 'Editing and clearing entries',
                        blocks: [
                            {
                                kind: 'list', items: [
                                    'Edit, from the card menu, corrects a BRN or changes the comments. Then Save.',
                                    'Complete leaves the casualty on the board. Move them anywhere else to reopen the entry.',
                                    'A board holds the 200 most recent casualties.',
                                    'A casualty on a repeat visit reads BRN (2), BRN (3), and so on.',
                                ]
                            },
                        ],
                    },
                ],
            },
            {
                id: 'medevac-9line',
                title: '9-line MEDEVAC',
                summary: 'Build, export, and import a 9-line request.',
                blocks: [
                    { kind: 'image', src: 'medevac-9line.png', srcMobile: 'medevac-9line-mobile.png', alt: '9-line MEDEVAC builder', caption: 'The 9-line builder.', side: 'left' },
                    { kind: 'p', text: 'Three ways in: the knowledge base ("9-Line MEDEVAC"), a PZ or LZ map pin\'s Build button, or picking MEDEVAC as an event category.' },
                    { kind: 'steps', items: [
                        'Choose the mode at the top right: W for wartime, P for peacetime.',
                        'Tap each numbered line and fill it: pickup site (Use current location fills it from GPS), radio, patients by precedence and type, special equipment, security or wound info, marking method, nationality, and NBC or terrain.',
                        'Use Next line, Clear line, and Accept as you work down.',
                        'Review the request and export it to hand off.',
                    ] },
                    { kind: 'note', text: 'Started from a map pin, line 1 is already filled with that pin\'s grid.' },
                ],
            },
            {
                id: 'burn-calculator',
                title: 'Burn calculator',
                summary: 'Estimate total body surface area burned and fluids.',
                blocks: [
                    { kind: 'image', src: 'burn-calculator.png', srcMobile: 'burn-calculator-mobile.png', alt: 'Burn calculator body diagram', caption: 'Marking TBSA.', side: 'right' },
                    { kind: 'p', text: 'Mark the burns on a body diagram and it works out total body surface area and fluids.' },
                    { kind: 'steps', items: [
                        'Open Burn Assessment in the knowledge base.',
                        'Tap each burned region on the body diagram. The Measurements panel keeps a running TBSA percentage.',
                        'Enter the patient weight in pounds. It converts to kilograms for you.',
                        'Read the Rule of Ten for the initial rate, titrated to urine output, and the Parkland Formula for the 24-hour volume, split first-8 and next-16 hours.',
                    ] },
                ],
            },
        ],
    },
    {
        id: 'training',
        label: 'Training & readiness',
        sections: [
            {
                id: 'training-completions',
                title: 'Training completions',
                summary: 'Track completed training, tied to the calendar.',
                blocks: [
                    { kind: 'image', src: 'training-completions.png', srcMobile: 'training-completions-mobile.png', alt: 'Training completions', caption: 'A training record.', side: 'left' },
                    { kind: 'p', text: 'Training you complete is recorded against you. A task shows its Conditions, Standards, and Performance Steps. An assigned task carries a Due or Overdue banner.' },
                    { kind: 'steps', items: [
                        'Open Training → the Library stop → STP 8-68W13, or open the task from your training list.',
                        'Work through it.',
                        'Tap Mark as Completed, or scroll to the end.',
                    ] },
                    { kind: 'note', text: 'If the task was scheduled on the calendar, completing it flips that event to done.' },
                ],
            },
            {
                id: 'certifications',
                title: 'Certifications',
                summary: 'Add, verify, renew, and file certifications from the Training drawer\'s Certs stop.',
                blocks: [
                    { kind: 'image', src: 'certifications.png', srcMobile: 'certifications-mobile.png', alt: 'Certifications list', caption: 'Certs and their status.', side: 'right' },
                    { kind: 'p', text: 'Certifications warn before they lapse. A supervisor manages them.' },
                    { kind: 'steps', items: [
                        'Open Training, then the Certs stop.',
                        'Pick the soldier in the personnel list.',
                        'Tap Add certification.',
                        'Fill Certification title and Cert #, then pick the Issued and Expires dates.',
                        'Tap Save certification.',
                    ] },
                    { kind: 'p', text: 'Each cert carries a status:' },
                    { kind: 'list', items: [
                        'Valid.',
                        'Expiring: within 90 days of its expiry date.',
                        'Expired.',
                        'No Date: no expiry on file.',
                    ] },
                    { kind: 'sub', text: 'A certification\'s card' },
                    { kind: 'p', text: ['Tap a cert title, then a holder row. The card\'s ', { btn: 'more-horizontal' }, ' menu holds Edit, Verify or Remove verification, Schedule renewal, Upload document or Replace document, and Delete certification.'] },
                    { kind: 'list', items: [
                        'Upload PDF files the certificate itself. View PDF opens it again.',
                        'Schedule renewal writes a certification-renewal event onto the calendar.',
                        'Verify records who confirmed the cert, and when.',
                    ] },
                    { kind: 'note', text: 'You can read your own certs on the Library stop but not add or edit them there. Ask your supervisor.' },
                    { kind: 'note', text: 'Primary, the flag that sets the credential on your profile, is an admin action, not a supervisor one.' },
                ],
            },
        ],
    },
    {
        id: 'communications',
        label: 'Messaging',
        sections: [
            {
                id: 'messaging',
                title: 'Messaging',
                summary: 'Secure messages inside and outside your cluster.',
                blocks: [
                    { kind: 'image', src: 'messaging.png', srcMobile: 'messaging-mobile.png', alt: 'Messaging conversation', caption: 'A conversation.', side: 'right' },
                    { kind: 'p', text: 'Messaging is end-to-end encrypted. Your cluster and its associated clusters appear on their own.' },
                    { kind: 'steps', items: [
                        'Open Messages and tap New.',
                        'Search your contacts, or look someone up: Scan QR Code, Enter User Code, or by email.',
                        'Tap the person to open the conversation.',
                    ] },
                    { kind: 'note', text: 'Someone who has never logged in cannot be messaged.' },
                ],
                subsections: [
                    {
                        id: 'messaging-media',
                        title: 'Photos, files, voice notes & sharing',
                        blocks: [
                            { kind: 'list', items: [
                                ['Tap the ', { btn: 'plus' }, ' in the composer to attach a photo or a file, or to share a calendar event or map overlay into the chat.'],
                                'Files can be any type up to 25 MB and are sent as-is. Tap a received file once to download it, then open, share, or save it.',
                                'Photos are compressed. Turn on "Send original" in the photo editor for full quality. Location and camera details are stripped either way.',
                                ['Hold the ', { btn: 'mic' }, ' mic button to record a voice note.'],
                                'To share a property item, event, or overlay, use that object\'s own menu → Share to chat, pick recipients, and send.',
                                'Long-press a message for Reply, Forward, Copy, Save media, and Delete.',
                            ] },
                            { kind: 'note', text: 'There is no file locker. An attachment lives in the conversation you sent it to and is removed after 21 days. Save anything you need to keep.' },
                            { kind: 'note', text: 'Attachments are encrypted on your device before they upload.' },
                        ],
                    },
                    {
                        id: 'messaging-self-notes',
                        title: 'Notes to self',
                        blocks: [
                            { kind: 'p', text: 'Your "Notes" conversation is a private thread with yourself, for a reminder or a scratch message. Start a new message and pick your own Notes row.' },
                        ],
                    },
                ],
            },
            {
                id: 'message-groups',
                title: 'Group conversations',
                summary: 'Create a group and manage who is in it.',
                blocks: [
                    { kind: 'image', src: 'group-info.png', srcMobile: 'group-info-mobile.png', alt: 'Group info page', caption: 'Managing a group.', side: 'left' },
                    { kind: 'p', text: 'A group is a shared conversation for a team or a task.' },
                    { kind: 'steps', items: [
                        'Tap New → New Group.',
                        'Enter a Group name.',
                        'Tick the members to include.',
                        'Tap Create Group.',
                    ] },
                    { kind: 'p', text: 'To manage it later, open the group and tap Group info.' },
                    { kind: 'list', items: [
                        ['Rename it with the ', { btn: 'pencil' }, ' pencil.'],
                        'Add members by Email or User Code.',
                        'Make a member primary: the admin badge.',
                        'Leave the group yourself.',
                        'A primary member can Purge the group.',
                    ] },
                ],
            },
            {
                id: 'outside-contacts',
                title: 'Outside contacts',
                summary: 'How someone without an account reaches your cluster, and what you do with what they send.',
                blocks: [
                    { kind: 'image', src: 'outside-contacts.png', srcMobile: 'outside-contacts-mobile.png', alt: 'Outside contact link', caption: 'A published line.', side: 'right' },
                    { kind: 'p', text: 'A supervisor publishes a link and a passphrase. Anyone holding both can reach your cluster without an account. The link opens a page of its own, not the app.' },
                    { kind: 'sub', text: 'What the outside person does' },
                    { kind: 'steps', items: [
                        'Open the link, or scan the QR, or type the code into the Unit code field.',
                        'Enter the Passphrase.',
                        'Pick a channel if more than one is open: Event request, Call, or Message.',
                        'Fill the form and submit with the round check button.',
                    ] },
                    { kind: 'note', text: 'They need the code and the passphrase. The link and the QR carry only the code. Never send the passphrase in the same message.' },
                    { kind: 'note', text: 'A code that does not exist gives them a hint under the field. A bad passphrase is only caught at submit, as "Submission rejected · Verify the unit code and passphrase with your medical section POC."' },
                    { kind: 'sub', text: 'What you see' },
                    { kind: 'p', text: 'Outside traffic lands in your cluster\'s system conversation in Messages.' },
                    { kind: 'list', items: [
                        'A one-way message appears as an ordinary inbound bubble under the sender\'s name.',
                        'A call rings whoever is on duty on that line.',
                        'An event request appears as a card tagged External · Unverified, listing From, Email, Window, and Title.',
                    ] },
                    { kind: 'sub', text: 'Acting on an event request' },
                    { kind: 'p', text: 'Open the card\'s action menu. It has three items.' },
                    { kind: 'list', items: [
                        'Approve and create event: writes an appointment naming the requester and their title, and posts "<title> accepted" in the conversation.',
                        'Decline and remove request: asks you to confirm, then posts "<title> declined".',
                        'Email requester: opens an email to them.',
                    ] },
                    { kind: 'note', text: 'The requester is never emailed automatically. If you want to answer, use Email requester.' },
                    { kind: 'note', text: 'Not a supervisor? Your own duty toggles are in Messaging settings under On-call, one row per line.' },
                    { kind: 'p', text: 'A supervisor can rotate the keys or delete the line at any time. With no line minted, the cluster cannot be reached from outside at all.' },
                ],
            },
            {
                id: 'on-call',
                title: 'On-call & the roster',
                summary: 'Mint an outside-contact line, publish its code, pick channels, and set who is on duty.',
                tier: 'supervisor',
                blocks: [
                    { kind: 'image', src: 'on-call.png', srcMobile: 'on-call-mobile.png', alt: 'On-call roster', caption: 'The on-call roster.', side: 'left' },
                    { kind: 'p', text: 'Outside contact is organized into lines. A line is one published way in, with its own passcode, passphrase, QR, channels, and duty roster. Mint as many as you need and they stay independent.' },
                    { kind: 'sub', text: 'Where it lives' },
                    { kind: 'p', text: 'The Outside contact section. Two ways in:' },
                    { kind: 'list', items: [
                        'Settings → Clusters → your cluster.',
                        ['Messages → the ', { btn: 'settings' }, ' gear (Messaging settings).'],
                    ] },
                    { kind: 'sub', text: 'Mint a line' },
                    { kind: 'steps', items: [
                        'Tap Mint a line. If you already have one, the action reads Add line.',
                        'Under Name, name it: "SD phone", for instance.',
                        'Under Passphrase, fill Passphrase and Confirm passphrase. Or tap Random to generate both.',
                        'Under Routing, pick who the line reaches.',
                        'Tap Mint.',
                    ] },
                    { kind: 'sub', text: 'Publish it' },
                    { kind: 'steps', items: [
                        'The line card shows the passcode and the full URL, each with its own copy button.',
                        ['For the QR, open the card\'s ', { btn: 'more-horizontal' }, ' menu → View.'],
                        'Hand out the URL or the QR, and the passphrase separately.',
                    ] },
                    { kind: 'note', text: 'The link and QR carry the passcode only. Someone needs the passphrase too, so do not send both by the same route.' },
                    { kind: 'sub', text: 'Channels' },
                    { kind: 'p', text: 'Each line\'s card has its own toggles.' },
                    { kind: 'list', items: [
                        'Event requests: outside parties can request event coverage.',
                        'Text messaging: outside senders can drop a sealed one-way note.',
                        'Calls: outside callers can ring whoever is on duty.',
                        'Outbound contact: your own members can email a secure 1:1 invite out. A different lane, so no passcode and no passphrase.',
                    ] },
                    { kind: 'sub', text: 'Who is on duty' },
                    { kind: 'steps', items: [
                        'Turn on Calls or Text messaging. The On-call row only appears once one of them is on.',
                        'Tap the On-call row. It lists everyone inside that line\'s Routing.',
                        'Toggle each person on or off as shifts change.',
                    ] },
                    { kind: 'note', text: 'The row reads "N of M on duty". "No one in scope" means the line addresses nobody. Edit its Routing first. A card warning "Reaches no one with a device" means the line goes nowhere.' },
                    { kind: 'sub', text: 'Rotate or delete' },
                    { kind: 'p', text: ['The card\'s ', { btn: 'more-horizontal' }, ' menu holds View, Edit, Rotate passcode, Rotate passphrase, and Delete.'] },
                    { kind: 'note', text: 'Rotating the passcode stops the current QR working. Reprint your poster before you redistribute.' },
                    { kind: 'note', text: 'Delete removes that line\'s QR and passphrase only. Getting it back means minting a new line and redistributing a new passphrase.' },
                ],
            },
        ],
    },
    {
        id: 'calendar',
        label: 'Calendar & scheduling',
        sections: [
            {
                id: 'calendar-events',
                title: 'Events & the calendar',
                summary: 'Month, day, and troops views; creating, editing, and deleting events.',
                blocks: [
                    { kind: 'image', src: 'calendar-month.png', srcMobile: 'calendar-month-mobile.png', alt: 'Calendar month view', caption: 'The month view.', side: 'right' },
                    { kind: 'p', text: ['The calendar carries your cluster\'s schedule: coverage, ranges, duty locations, appointments, training. The bar across the bottom (the island) switches between Month, Day, and Troops to Task. On a phone it also carries the round ', { btn: 'plus' }, ' (Add event) button; on desktop Add event sits in the header.'] },
                    { kind: 'sub', text: 'Create an event' },
                    { kind: 'steps', items: [
                        ['Tap ', { btn: 'plus' }, ' (Add event): the round button on the island on a phone, the header pill on desktop. The form opens straight away. Long-pressing a day gives you a quick Add Event with that date already set.'],
                        'Enter an Event title. It is required.',
                        'Pick a Category: Training, Duty, Range, Appointment, Mission, MEDEVAC, Leave, or Other.',
                        'With sub-units defined, a Sub-unit picker appears. It defaults to yours; HQ / Common puts the event in front of every sub-unit.',
                        'Set the time: toggle All day, or set Start and End date and time.',
                        'Optional: a color swatch, a Location (which links a map overlay), Description / OPORD notes, Equipment from the property book, and Personnel.',
                        ['Tap the ', { btn: 'check' }, ' check pill in the header. The event syncs to everyone in your cluster.'],
                    ] },
                    { kind: 'note', text: 'Loaned to another cluster and a Cluster picker appears while you create, so you choose which schedule it lands on. An edit never shows it: an event keeps the cluster it was made in.' },
                    { kind: 'note', text: 'Pick MEDEVAC as the category to attach a 9-line to the event.' },
                    { kind: 'sub', text: 'Edit, move, or delete' },
                    { kind: 'steps', items: [
                        'Tap the event to open it.',
                        ['Tap the ', { btn: 'more-horizontal' }, ' (More) menu for Edit, Move, Share to chat, Add to phone calendar, CONOP PDF, and Delete. CONOP PDF appears only when the event has a map overlay or feature linked to it.'],
                        'Edit reopens the form, now with a Status row: Pending, Active, Done, or Cancelled. Change what you need and Save.',
                        'Move puts you in move-mode: tap a day in the month view to relocate it.',
                        'Delete asks you to confirm. It removes the event for every cluster member.',
                    ] },
                    { kind: 'note', text: 'A vehicle out on dispatch shows an all day entry on the day its dispatch expires. Tapping it opens the dispatch, not an event, and the calendar cannot edit or delete it. See "Vehicles, PMCS & dispatch".' },
                ],
                subsections: [
                    {
                        id: 'calendar-views',
                        title: 'Views',
                        blocks: [
                            { kind: 'list', items: [
                                'Month: the whole month including weekends, colored by category.',
                                'Day: a flat Summary read-out of one day.',
                                'Troops to Task: one column per day, with each person\'s events sitting as day blocks in their lane.',
                            ] },
                        ],
                    },
                    {
                        id: 'calendar-import/export',
                        title: 'Importing / exporting a schedule',
                        blocks: [
                            { kind: 'p', text: ['Both live under the header ', { btn: 'more-horizontal' }, ' (More) menu → Data.'] },
                            { kind: 'sub', text: 'Import' },
                            { kind: 'steps', items: [
                                ['Tap ', { btn: 'more-horizontal' }, ' → Data → Import CSV.'],
                                'Drop a CSV, or tap to browse. Download template gives you the exact columns.',
                                'Check the preview table (Title, Date, Time, Category) and any skipped rows.',
                                'Tap "Import N events".',
                            ] },
                            { kind: 'sub', text: 'Export' },
                            { kind: 'steps', items: [
                                ['Tap ', { btn: 'more-horizontal' }, ' → Data.'],
                                'Export .ics for the whole calendar, or Export Troops-to-Task .csv for a person by day matrix. The CSV covers every day that carries an event, not just the day you are on.',
                            ] },
                        ],
                    },
                    {
                        id: 'calendar-settings',
                        title: 'Settings & filters',
                        blocks: [
                            { kind: 'p', text: ['The header ', { btn: 'more-horizontal' }, ' (More) menu → Settings opens Calendar Settings.'] },
                            { kind: 'list', items: [
                                'Supervisors set the cluster default color for each category there.',
                                'On a phone the cluster, sub-unit, and personnel filters live there too.',
                            ] },
                            { kind: 'note', text: 'On desktop those filters sit in the left rail under the mini month, so Settings carries only the category colors.' },
                        ],
                    },
                ],
            },
            {
                id: 'troops-to-task',
                title: 'Troops to Task',
                summary: 'Personnel lanes across a multi-day timeline.',
                blocks: [
                    { kind: 'image', src: 'troops-to-task.png', srcMobile: 'troops-to-task-mobile.png', alt: 'Troops to Task view', caption: 'Matching people to the day.', side: 'right' },
                    { kind: 'p', text: 'Troops to Task gives every person in your cluster a lane across the timeline, with their events stacked in it. Each column is one day, so an event fills the days it runs across. Events with nobody assigned sit in an Unassigned row at the bottom.' },
                    { kind: 'steps', items: [
                        'Switch to Troops to Task on the island.',
                        'Scroll sideways to move through days, or tap the date to jump.',
                        'Tap an event to open it. Right-click an event on desktop for the action menu.',
                    ] },
                    { kind: 'note', text: 'With sub-units defined, people group under collapsible headers. A collapsed group rolls its members\' events into one summary lane.' },
                ],
            },
        ],
    },
    {
        id: 'map',
        label: 'Map & navigation',
        sections: [
            {
                id: 'map-overlays',
                title: 'Map & navigation overlays',
                summary: 'Create an overlay, import GPX / KML / Geo-PDF / MBTiles, work the overlay row menu.',
                blocks: [
                    { kind: 'image', src: 'map-overlay.png', srcMobile: 'map-overlay-mobile.png', alt: 'Map overlay', caption: 'A navigation overlay.', side: 'left' },
                    { kind: 'p', text: 'An overlay is one set of pins, routes, and areas. Open the map from Map Overlay in the side navigation (desktop: Ctrl+Alt+O).' },
                    { kind: 'sub', text: 'Create an overlay' },
                    { kind: 'steps', items: [
                        ['Tap ', { btn: 'plus' }, ' (Add to map).'],
                        'Tap New overlay.',
                    ] },
                    { kind: 'sub', text: 'Import one' },
                    { kind: 'steps', items: [
                        ['Open the header ', { btn: 'more-horizontal' }, ' (More actions) menu.'],
                        'Tap Import, then GPX/KML, Geo-PDF, or MBTiles.',
                        'Pick the file.',
                    ] },
                    { kind: 'note', text: 'A Geo-PDF without georeference asks for bounds: North (lat), West (lng), East (lng), South (lat). The app reads them automatically when the PDF carries them.' },
                    { kind: 'sub', text: 'The overlay row menu' },
                    { kind: 'p', text: ['Open it with the row\'s ', { btn: 'more-horizontal' }, ' (More actions) button, or long-press the row (right-click on desktop). It holds, in order:'] },
                    { kind: 'list', items: [
                        'Hide on map / View on map.',
                        'Rename.',
                        'Share to chat.',
                        'Download offline tiles, or Remove offline tiles once they are cached.',
                        'Delete.',
                    ] },
                    { kind: 'note', text: 'An overlay shared to you is read-only: the menu offers only the visibility toggle.' },
                    { kind: 'note', text: 'An overlay attached to a calendar event gets an Open linked calendar event button on its row. You make that link from the event, not the map. See "Events & the calendar".' },
                ],
            },
            {
                id: 'map-coordinates',
                title: 'Coordinates & navigating',
                summary: 'Set the coordinate and bearing format, read a grid off the map, measure, and read a saved route.',
                blocks: [
                    { kind: 'image', src: 'map-coordinates.png', srcMobile: 'map-coordinates-mobile.png', alt: 'Coordinate readout and go-to card', caption: 'Coordinates and go-to.', side: 'right' },
                    { kind: 'sub', text: 'Set the formats' },
                    { kind: 'steps', items: [
                        ['Open the header ', { btn: 'more-horizontal' }, ' (More actions) menu, then Settings. On a phone the item reads Overlays & settings.'],
                        'Coordinate display sets the readout format. The buttons read MGRS, UTM, and LL (lat / long).',
                        'Bearing reference sets north. The buttons read T (true), G (grid), and M (magnetic). Declination is handled for you.',
                        'MGRS grid draws a coordinate grid over the map.',
                        'Always show labels off labels only the feature you have selected.',
                    ] },
                    { kind: 'note', text: 'The same screen carries the terrain layers: Elevation shading, Contour lines, Land cover, Water, Buildings, and Roads and trails.' },
                    { kind: 'sub', text: 'Read a point off the map' },
                    { kind: 'steps', items: [
                        'Press and hold the map. On desktop a single click also works.',
                        'A Temp point card gives the MGRS, UTM, and Lat / Lng.',
                        'Use its header buttons to Save as waypoint or Navigate from here.',
                    ] },
                    { kind: 'note', text: 'On a phone a plain tap does nothing: you have to hold. Hold is ignored while you are drawing a route or area, or measuring. A saved point is named Point 1, Point 2, and so on.' },
                    { kind: 'note', text: 'The bottom island also has a coordinate button that opens a Coordinates panel with MGRS, UTM, Lat / Lng, and Address, each with its own copy button.' },
                    { kind: 'sub', text: 'Measure distance and bearing' },
                    { kind: 'steps', items: [
                        ['Tap ', { btn: 'plus' }, ' (Add to map) → New feature → Measure.'],
                        'Tap the first point, then the second. Distance and bearing appear at the bottom left.',
                        'A third tap starts over from that point.',
                        ['Tap ', { btn: 'plus' }, ' again (Exit measure mode) when you are done.'],
                    ] },
                    { kind: 'note', text: 'A measurement is not saved and creates no feature. It clears when you leave the mode.' },
                    { kind: 'sub', text: 'A saved route' },
                    { kind: 'list', items: [
                        'Each leg row gives distance, bearing, and the end point: a waypoint name if one is within 15 m, otherwise a grid. Tap the row to zoom the map to that leg.',
                        'The footer row gives the total distance.',
                        'Pace converts the legs to a pace count: Off, 100, or 80.',
                        'Strip map exports the route as a PDF.',
                    ] },
                    { kind: 'note', text: 'Strip map and the leg list are route-only. Waypoints and areas do not have them.' },
                ],
            },
            {
                id: 'map-waypoints',
                title: 'Waypoints, routes & areas',
                summary: 'Drop a pin, draw a route, mark an area, and edit a feature.',
                blocks: [
                    { kind: 'image', src: 'map-waypoints.png', srcMobile: 'map-waypoints-mobile.png', alt: 'Waypoint glyph picker', caption: 'The pin library.', side: 'left' },
                    { kind: 'p', text: ['All three start the same way: tap ', { btn: 'plus' }, ' (Add to map) → New feature.'] },
                    { kind: 'sub', text: 'Drop a pin' },
                    { kind: 'steps', items: [
                        'Choose Drop pin.',
                        'Tap the map.',
                        'Pick the glyph. They are grouped Basic, Forces, Zones, Mission, Assets, and Caution: LZ, PZ, DZ, Rally, OBJ, CCP, AXP, Target, Supply, Vehicle, Medic, Comms, Hazard, Friendly, Enemy, Neutral, and three plain shapes.',
                    ] },
                    { kind: 'sub', text: 'Draw a route' },
                    { kind: 'steps', items: [
                        'Choose Route.',
                        'Tap each point in order. Undo last vertex drops the point you just placed.',
                        'Tap Save as route.',
                    ] },
                    { kind: 'sub', text: 'Mark an area' },
                    { kind: 'steps', items: [
                        'Choose Area.',
                        'Tap at least three points.',
                        'Tap Save as area.',
                    ] },
                    { kind: 'note', text: 'New features are named Point 1, Route 1, Area 1, and so on. Edit one to rename it, recolor it, change its glyph, or add notes.' },
                    { kind: 'note', text: ['A PZ or LZ pin carries a 9-line MEDEVAC block in its editor. Tap Build to open the 9-line with line 1 already filled from the pin\'s grid.'] },
                    { kind: 'note', text: 'Turn on Add to tracking board in a feature\'s editor to make it a Tracking Board station. See "Setting up stations".' },
                ],
            },
            {
                id: 'offline-maps',
                title: 'Offline maps & import / export',
                summary: 'Cache an overlay\'s map tiles on the device, and remove them again.',
                blocks: [
                    { kind: 'image', src: 'offline-maps.png', srcMobile: 'offline-maps-mobile.png', alt: 'Offline tile download', caption: 'Downloading tiles.', side: 'right' },
                    { kind: 'p', text: 'Download an overlay\'s tiles and its map still draws with no signal.' },
                    { kind: 'steps', items: [
                        ['Open the overlay row\'s ', { btn: 'more-horizontal' }, ' (More actions) menu.'],
                        'Tap Download offline tiles. The row spins, then shows a green wifi icon when it is cached.',
                        'To free the space, open the same menu and tap Remove offline tiles.',
                    ] },
                    { kind: 'note', text: 'Neither action asks you to confirm: both start immediately. There is no size estimate and no zoom choice; the zoom range is fixed per basemap.' },
                    { kind: 'note', text: 'Download offline tiles is unavailable on an overlay with no features, while another download is running, and on a read-only overlay shared to you.' },
                ],
            },
        ],
    },
    {
        id: 'property',
        label: 'Property and Class VIII',
        sections: [
            {
                id: 'property-book',
                title: 'The property book',
                summary: 'Organize items by location, room, and vehicle.',
                blocks: [
                    { kind: 'image', src: 'property-book.png', srcMobile: 'property-book-mobile.png', alt: 'Property location tree', caption: 'The location tree.', side: 'left' },
                    { kind: 'p', text: ['Items live in a tree of locations (buildings, rooms, vehicles) that you build to match your footprint. The ', { btn: 'plus' }, ' button opens Add to Property Book, holding New Item, New Location, and Data & labels.'] },
                    { kind: 'sub', text: 'Add a location (building, room, or zone)' },
                    { kind: 'steps', items: [
                        ['Tap ', { btn: 'plus' }, ' → New Location.'],
                        'Enter a Location name.',
                        'To put a room inside a building, pick the building under Parent location.',
                        'Leave Type on Area for buildings, rooms, and zones.',
                        'Optional: attach a photo to use as the map tile.',
                        'Tap Save.',
                    ] },
                    { kind: 'sub', text: 'Add an item and place it' },
                    { kind: 'steps', items: [
                        ['Tap ', { btn: 'plus' }, ' → New Item, or a location\'s menu → New item.'],
                        'Fill Item name, Nomenclature, Material/NSN, and LIN.',
                        'Set the class: Consumable, Durable, or Sensitive.',
                        'For serial-numbered gear, turn on Track individually (serialized) and add each serial. Otherwise set a Quantity and Unit of issue (EA, SET, PR…).',
                        'Pick the Location. Add a Holder and a Parent item if they apply.',
                        'Tap Save.',
                    ] },
                    { kind: 'note', text: 'Search from the top of the book to jump to any item or location.' },
                ],
                subsections: [
                    {
                        id: 'property-vehicles',
                        title: 'Vehicles, PMCS & dispatch',
                        blocks: [
                            { kind: 'p', text: 'A vehicle is a location with its Type set to Vehicle. It then carries its own maintenance and dispatch timeline, and its BII can be signed onto the hand receipt.' },
                            { kind: 'steps', items: [
                                ['Tap ', { btn: 'plus' }, ' → New Location.'],
                                'Name it. Put the bumper number in the name: there is no separate bumper field.',
                                'Set Type to Vehicle.',
                                'Optional: pick a Hand-receipt LIN so the vehicle carries its authorized BII.',
                                'Tap Save.',
                            ] },
                            { kind: 'p', text: 'The vehicle\'s menu now carries PMCS and Dispatch, which only appear on vehicles, plus New item for loading its BII.' },
                            { kind: 'sub', text: 'Dispatch (DA 5982/5987)' },
                            { kind: 'steps', items: [
                                'Open the vehicle\'s menu → Dispatch.',
                                'Set Dispatch expires, Odometer out, Operator, and TC.',
                                'Tap Dispatch. You can scan the paper form to attach it.',
                                'When the vehicle comes back, open Dispatch again, fill Return date and Odometer in, then tap Return.',
                            ] },
                            { kind: 'sub', text: 'PMCS (5988/5988E)' },
                            { kind: 'steps', items: [
                                'Open the vehicle\'s menu → PMCS.',
                                'Enter Mileage and fuel level.',
                                'Pick the Operator, and the Mechanic if there is one.',
                                'Use Report a fault to stage each fault.',
                                'Tap Record PMCS. The readings and faults commit as one event.',
                                ['Later, tap an open fault\'s ', { btn: { icon: 'x', variant: 'danger' } }, ' to mark it corrected.'],
                            ] },
                            { kind: 'note', text: 'Recent dispatch and PMCS activity also appear on the Sign-outs tab, under their own groups.' },
                        ],
                    },
                ],
            },
            {
                id: 'property-accountability',
                title: 'Hand receipts, shortages & turn-in',
                summary: 'Your primary hand receipt, shortages, DA 2062 sign-out, and DA 3161 turn-in.',
                blocks: [
                    { kind: 'image', src: 'property-hand-receipt.png', srcMobile: 'property-hand-receipt-mobile.png', alt: 'Authorized items hand receipt', caption: 'The primary hand receipt.', side: 'left' },
                    { kind: 'p', text: 'The property book also tracks what you are accountable for: what you are authorized, what you hold, and who has signed for it.' },
                    { kind: 'p', text: 'Two rows carry this, both sitting just above Zones in the location list: Cluster Hand Receipt and Cluster Shortages. On a computer they are in the left rail. On a phone, tap the Locations pill first.' },
                ],
                subsections: [
                    {
                        id: 'authorized-items',
                        title: 'Your primary hand receipt (authorized items)',
                        blocks: [
                            { kind: 'p', text: 'This list is your hand receipt: the LINs you are signed for, and under each one the items that make it up. You build it yourself. There is no catalog to sync.' },
                            { kind: 'steps', items: [
                                'Tap the Cluster Hand Receipt row. The pane is titled Authorized items.',
                                'Tap Add authorized item.',
                                'Pick the LIN. With none yet, choose "+ New LIN (top-level)" and give it a Set name and a LIN number. A LIN is a header, not a counted item.',
                                'With a LIN picked, fill the component: Component role (Tourniquet, say), Product name (CAT), Material/NSN, and Authorized qty (BOM).',
                                'Tap Save.',
                            ] },
                            { kind: 'note', text: 'Those field names are the grey placeholder text inside each empty box. They disappear as you type.' },
                            { kind: 'note', text: 'On hand rolls up on its own from stock already in the book: anything filed under the same LIN with the same NSN. A component row reads on-hand / authorized; the LIN header carries a fill bar.' },
                            { kind: 'note', text: 'Choose "+ Custom item (wishlist)" for something you want stocked but are not signed for. It asks for a Desired qty (par) instead of an authorized quantity.' },
                            { kind: 'note', text: 'A row\'s menu offers View, Edit, and Delete. Deleting a LIN moves its items to Unassigned and keeps them on hand.' },
                            { kind: 'note', text: 'Import from CSV, at the top of the pane, seeds the whole hand receipt at once. The authorized column is headed Auth.' },
                        ],
                    },
                    {
                        id: 'property-shortages',
                        title: 'Shortages',
                        blocks: [
                            { kind: 'image', src: 'property-shortages.png', srcMobile: 'property-shortages-mobile.png', alt: 'Shortages report', caption: 'Shortages by LIN.', side: 'right' },
                            { kind: 'p', text: 'Shortages is authorized minus on-hand, grouped under each LIN.' },
                            { kind: 'steps', items: [
                                'Tap the Cluster Shortages row, just below the hand receipt. The pane is titled Shortages.',
                                'Each group header is a LIN. Each row under it is a short line, with the gap on the right.',
                                'Tap a row to find the stock you do hold on the map.',
                                'Tap the download button in the header for the DA 2062 shortage annex.',
                            ] },
                            { kind: 'list', items: [
                                'A line is short when on-hand falls below authorized. An item with no authorized quantity is never short.',
                                'Staging an item for turn-in counts it as zero on hand, so the shortage appears immediately.',
                                'Biggest gap sorts first. Items with no LIN group under Custom.',
                            ] },
                            { kind: 'note', text: '"No authorized quantities yet" means nothing is authorized. Build the hand receipt, or import a CSV with a Quantity Authorized column.' },
                        ],
                    },
                    {
                        id: 'da2062-hand-receipts',
                        title: 'Signing property out (DA 2062)',
                        blocks: [
                            { kind: 'image', src: 'property-da2062.png', srcMobile: 'property-da2062-mobile.png', alt: 'DA 2062 sign-out', caption: 'Signing items out.', side: 'left' },
                            { kind: 'p', text: 'A DA 2062 signs items to a person, inside your cluster or outside it, and produces the printable form.' },
                            { kind: 'steps', items: [
                                ['Tap ', { btn: 'plus' }, ' → New DA 2062.'],
                                'Under "Sign to", pick a cluster member, or add an outside recipient by name.',
                                'Select the items. Each quantity is capped at on-hand.',
                                'Turn on "Move to recipient\'s zone" if the item physically leaves its location. Add notes if you need them.',
                                'Tap Sign out. The recipient signs on the pad and the app builds the 2062 to print or export.',
                            ] },
                            { kind: 'p', text: 'To sign items back in: Sign-outs tab → Signed Out → the receipt\'s menu → Sign in. You pick the location the item returns to.' },
                            { kind: 'p', text: 'To correct an open receipt: its menu → Edit. Tick lines to remove, re-cut a quantity, or add items. Nothing changes until you Save, so Cancel drops the whole edit.' },
                            { kind: 'note', text: 'An item signed out still belongs to you on the book. The hand receipt records who is holding it; it does not move accountability off your PHR.' },
                        ],
                    },
                    {
                        id: 'da3161-turnin',
                        title: 'Turning property in (DA 3161)',
                        blocks: [
                            { kind: 'p', text: 'Stage items as you set them aside, then clear the whole batch on one DA 3161 when you make the depot trip.' },
                            { kind: 'steps', items: [
                                'Open an item\'s menu → Logistics → Stage for turn-in.',
                                'Staged items collect in a Pending Turn-In zone at the foot of the location list. They stay on hand and accountable, but their lines read short.',
                                'Review the batch on the Sign-outs tab, under Turn-In. Use View to open the zone.',
                                'At the depot, tap Complete turn-in, then Complete to confirm.',
                                'Completed items leave the active book. Reopen the paperwork with View DA 3161.',
                            ] },
                            { kind: 'note', text: 'Delete on a pending turn-in un-stages every item back to where it came from. It only works before you complete the turn-in; on a completed DA 3161, Delete removes the record only.' },
                        ],
                    },
                    {
                        id: 'personal-property',
                        title: 'Personal vs cluster property',
                        blocks: [
                            { kind: 'p', text: 'An item belongs either to the cluster or to you. Personal property follows you instead of staying with the cluster.' },
                            { kind: 'steps', items: [
                                'Open the item\'s menu → Logistics → Mark as mine. Mark as cluster property hands it back.',
                                'To see only your own, use the left-rail My property filter → My property only.',
                            ] },
                            { kind: 'note', text: 'Cluster property is the default and stays on the cluster book. Personal property is scoped to you and follows your member zone.' },
                        ],
                    },
                ],
            },
            {
                id: 'property-scan',
                title: 'Scanning, labels & data',
                summary: 'Find items by camera; print labels; import / export.',
                blocks: [
                    { kind: 'image', src: 'property-scan.png', srcMobile: 'property-scan-mobile.png', alt: 'Item scanner', caption: 'Scanning to locate an item.', side: 'right' },
                    { kind: 'p', text: 'Point the camera at an item to find it, and move the book in and out as CSV.' },
                    { kind: 'list', items: [
                        ['Tap the ', { btn: 'camera' }, ' Camera button and point it at an item\'s printed label. You can locate it on the map or mark it expended.'],
                        'To make an item recognizable without a barcode, use its menu → Logistics → Enroll Visual ID.',
                        ['Print labels from ', { btn: 'plus' }, ' → Data & labels → Print labels, or a single item or zone from its own menu. Pick Address or File-folder stock.'],
                        ['Import or export the book as CSV from ', { btn: 'plus' }, ' → Data & labels.'],
                    ] },
                    { kind: 'note', text: 'A CSV import merges. It never wipes the book.' },
                ],
            },
        ],
    },
];

export const UserGuideAnchorsById: Record<string, GuideSection | GuideSubsection> =
    UserGuide.reduce((acc, chapter) => {
        for (const section of chapter.sections) {
            acc[section.id] = section;
            for (const sub of section.subsections ?? []) acc[sub.id] = sub;
        }
        return acc;
    }, {} as Record<string, GuideSection | GuideSubsection>);

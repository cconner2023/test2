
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

export const USER_GUIDE_VERSION = '2.10.0';

export const UserGuide: GuideChapter[] = [
    {
        id: 'getting-started',
        label: 'Getting Started',
        sections: [
            {
                id: 'the-basics',
                title: 'The basics',
                summary: 'install, offline, menu, navigation, keyboard shortcuts',
                blocks: [
                    { kind: 'p', text: 'An offline-first app for triage, training, messaging, navigation, and property.' },
                ],
                subsections: [
                    {
                        id: 'installing',
                        title: 'Install the app',
                        blocks: [
                            { kind: 'p', text: 'Everything works in a browser. An installed app opens faster and is more reliable offline.' },
                            { kind: 'sub', text: 'iPhone / iPad' },
                            { kind: 'steps', items: [
                                'Open the app in Safari.',
                                'Tap Share, then "Add to Home Screen". Scroll down if you do not see it.',
                                'Tap Add.',
                            ] },
                            { kind: 'sub', text: 'Android / desktop' },
                            { kind: 'steps', items: [
                                'Open the app in Chrome or Edge.',
                                'Tap Install when prompted.',
                                'No prompt: use the install icon in the address bar, or "Install app" in the browser menu.',
                            ] },
                        ],
                    },
                    {
                        id: 'working-offline',
                        title: 'Work offline',
                        blocks: [
                            { kind: 'p', text: 'Your changes are encrypted, queued on the device, and sent when you reconnect. Encounter notes are the exception: they stay on the device.' },
                            { kind: 'list', items: [
                                ['Settings ', { btn: 'chevron-right' }, ' Local Storage shows what is cached and what has synced.'],
                                'When an "Update Available" card appears, install it to prevent errors.',
                            ] },
                            { kind: 'note', text: 'We build frequently and remove bugs as we find them. The development team is one PA.' },
                        ],
                    },
                    {
                        id: 'getting-around',
                        title: 'Get around',
                        blocks: [
                            { kind: 'sub', text: 'On a phone' },
                            { kind: 'p', text: 'Tap the menu button at the top left, or drag in from the left edge.' },
                            { kind: 'sub', text: 'On a computer' },
                            { kind: 'p', text: 'Use the left navigation bar. Tap your avatar to widen it. Back, Search, Import, and Messages are at the top.' },
                            { kind: 'sub', text: 'Menu tips' },
                            { kind: 'list', items: [
                                'Long-press a row to Pin, Unpin, Move Up, Move Down, or Hide it.',
                                'A red dot means something needs your attention.',
                                'The foot of the menu shows Connected or Offline, and your version.',
                            ] },
                        ],
                    },
                    {
                        id: 'desktop-shortcuts',
                        title: 'Desktop keyboard shortcuts',
                        blocks: [
                            { kind: 'p', text: 'Hold Ctrl and Alt, then press the letter. Or tap a row below.' },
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
                            { kind: 'p', text: 'Press Esc to go back one layer.' },
                            { kind: 'note', text: 'Shortcuts do not work while you type in a text field.' },
                        ],
                    },
                ],
            },
            {
                id: 'accounts-roles',
                title: 'Your account',
                summary: 'cluster, roles, guest, profile, password, email, sign out, leave cluster, delete account, inactive account, account expiration',
                blocks: [
                    { kind: 'p', text: 'Your account belongs to a cluster: the team that shares your schedule, tracking board, and property book. Nearby clusters are associated automatically based on your location, so you can reach out for help if you\'re alone and afraid.' },
                    { kind: 'list', items: [
                        'Medic: the base role. Everyone has it.',
                        'Supervisor: manages personnel, readiness, and the on-call roster.',
                        'Provider: excluded from the readiness statistics.',
                    ] },
                    { kind: 'note', text: 'No account? Tap Request Account on the login screen, or ask a supervisor to add you.' },
                    { kind: 'note', text: 'A guest can use only ADTMC, Blank Note, TC3, Import Note, and the Training library.' },
                ],
                subsections: [
                    {
                        id: 'your-profile',
                        title: 'Profile',
                        blocks: [
                            { kind: 'p', text: 'Tap your name card at the top of Settings.' },
                            { kind: 'list', items: [
                                'Tap Edit Photo to set an avatar.',
                                ['Tap ', { btn: 'more-horizontal' }, ' for Copy user ID or Share ID QR. Others scan the QR to message you.'],
                                'Tap Request Change to change your name, rank, or credential. Your supervisor approves it.',
                            ] },
                        ],
                    },
                    {
                        id: 'account-actions',
                        title: 'Account actions',
                        blocks: [
                            { kind: 'p', text: 'These are at the bottom of your profile.' },
                            { kind: 'list', items: [
                                'Change Password and Change Email.',
                                'Sign Out: signs out all linked devices. Your conversations are backed up and restored at the next login.',
                                'Leave Cluster: you lose access to that cluster until a supervisor adds you to another.',
                                'Delete Account: purges all your data. It is permanent and cannot be recovered.',
                            ] },
                        ],
                    },
                    {
                        id: 'account-expiration',
                        title: 'Account expiration',
                        blocks: [
                            { kind: 'p', text: 'An account with no activity for 5 months is deleted automatically. It is permanent and cannot be recovered.' },
                            { kind: 'list', items: [
                                'To keep your account, sign in and open the app online at least once every 5 months.',
                                'Offline use does not count until you reconnect.',
                                ['Keep Activity Tracking on in Settings ', { btn: 'chevron-right' }, ' Security. If it is off, only sign-ins and session renewals count.'],
                                'Account deleted? Tap Request Account on the login screen, or ask a supervisor to add you.',
                            ] },
                            { kind: 'note', text: 'You do not get a warning before the deletion.' },
                        ],
                    },
                ],
            },
            {
                id: 'security',
                title: 'Security',
                summary: 'password reset, app lock, PIN, Face ID, Touch ID, link a device',
                subsections: [
                    {
                        id: 'password-recovery',
                        title: 'Forgot your password',
                        blocks: [
                            { kind: 'steps', items: [
                                'On the login screen, tap "Forgot password?" and enter your email.',
                                'Open the link on a device where you are already logged in. It works once and expires in 24 hours.',
                                'Set a new password of at least 12 characters.',
                            ] },
                            { kind: 'note', text: 'If you reset on a new browser or device, your conversation history will be bricked.' },
                            { kind: 'note', text: '.mil and .health addresses block my server. You can still ask for a reset, but I will have to email you individually.' },
                        ],
                    },
                    {
                        id: 'app-security',
                        title: 'App lock',
                        blocks: [
                            { kind: 'image', src: 'app-security.png', alt: 'Security settings', caption: 'Security settings.' },
                            { kind: 'steps', items: [
                                ['Open Settings ', { btn: 'chevron-right' }, ' Security.'],
                                'Turn on App Lock. It locks when you reopen the app and after inactivity.',
                                'Optional: set a 4-digit PIN, or turn on Face ID / Touch ID.',
                            ] },
                        ],
                    },
                    {
                        id: 'linked-devices',
                        title: 'Link a device',
                        blocks: [
                            { kind: 'image', src: 'linked-devices.png', alt: 'Linked devices QR', caption: 'Scanning to link a device.' },
                            { kind: 'steps', items: [
                                'On the new device, open the login screen and tap Link Device. It shows a QR code.',
                                ['On your signed-in device, open Settings ', { btn: 'chevron-right' }, ' Profile ', { btn: 'chevron-right' }, ' Linked Devices.'],
                                'Tap Link a device and scan the code.',
                            ] },
                        ],
                    },
                ],
            },
        ],
    },
    {
        id: 'triage',
        label: 'ADTMC and Documentation',
        sections: [
            {
                id: 'triage-algorithms',
                title: 'ADTMC',
                summary: 'MEDCOM PAM 40-7-21, sick call, algorithm, disposition, triage',
                blocks: [
                    { kind: 'p', text: 'MEDCOM PAM 40-7-21, verbatim from the updated doctrine.' },
                    { kind: 'steps', items: [
                        'Open a category and choose the complaint.',
                        'Answer the cards.',
                        'On Action Required cards, pick Performed or Deferred / Not Indicated.',
                        ['When the disposition appears, tap ', { btn: 'chevron-right' }, ' to open the note.'],
                    ] },
                    { kind: 'note', text: ['Tap ', { btn: 'info' }, ' for General Information, Differentials, and MEDCOM / STP training on that complaint.'] },
                ],
                subsections: [
                    {
                        id: 'screeners',
                        title: 'Screeners',
                        blocks: [
                            { kind: 'p', text: 'GAD-7, PHQ-2 / PHQ-9, MACE 2, and AUDIT-C.' },
                            { kind: 'steps', items: [
                                'On a Screening Tool card, tap Start Screening.',
                                'Answer each question.',
                                'Tap Complete Screening. The score goes into your note.',
                            ] },
                            { kind: 'note', text: 'A screener opened from the Training library does not go into a note.' },
                        ],
                    },
                ],
            },
            {
                id: 'writing-notes',
                title: 'Write a note',
                summary: 'chief complaint, HPI, physical exam, differential, plan, full note, seed, chips, decision making',
                blocks: [
                    { kind: 'p', text: 'After ADTMC, Write Note holds the sections and Full Note shows the result.' },
                    { kind: 'steps', items: [
                        'Fill the sections: Chief Complaint, History of Present Illness, Physical Exam, Differential Diagnosis, and Plan.',
                        ['Tap ', { btn: 'chevron-right' }, ' Next. Choose Include DM or Exclude DM if asked.'],
                        ['Tap ', { btn: { icon: 'check', label: 'Done' } }, ' Done to save, export, share, log training, or continue in Blank Note.'],
                    ] },
                    { kind: 'note', text: ['Settings ', { btn: 'chevron-right' }, ' App Content ', { btn: 'chevron-right' }, ' Seed note from algorithm (beta) pre-fills the note. Seeded items show as chips. If you change an answer, the chips change and your own text stays.'] },
                ],
                subsections: [
                    {
                        id: 'blank-note',
                        title: 'Blank Note',
                        blocks: [
                            { kind: 'p', text: 'Write a note without starting from ADTMC.' },
                            { kind: 'list', items: [
                                'Tap a section to fill it. To attach an algorithm, open Assessment and tap ADTMC.',
                                'Import Medic Note opens a medic\'s note so you can add to it.',
                                'Templates applies one of your note templates.',
                            ] },
                        ],
                    },
                    {
                        id: 'my-notes',
                        title: 'My Notes',
                        blocks: [
                            { kind: 'p', text: 'Keeps five notes, encrypted, on this device only.' },
                            { kind: 'list', items: [
                                'Save: tap Done, then Save to My Notes. This also works for blank, TC3, and imported notes.',
                                'Reopen: open the menu, then tap the note under My Notes.',
                                ['Change: tap ', { btn: 'more-horizontal' }, ' ', { btn: 'chevron-right' }, ' Edit, then Done ', { btn: 'chevron-right' }, ' Update My Notes. The previous version is destroyed.'],
                                ['Delete: tap ', { btn: 'more-horizontal' }, ' ', { btn: 'chevron-right' }, ' Delete. There is no confirmation.'],
                            ] },
                            { kind: 'note', text: 'At five notes, the next save replaces the oldest.' },
                        ],
                    },
                    {
                        id: 'sharing-notes',
                        title: 'Export, share, and import',
                        blocks: [
                            { kind: 'p', text: 'Notes are not stored on the server. You move them.' },
                            { kind: 'sub', text: 'Send it' },
                            { kind: 'list', items: [
                                'Copy note text: paste it into the EHR.',
                                'Copy encoded text or Share note as image: move it to another device.',
                                'Export SF600 PDF or Export DD689 PDF: opens Patient Identification first.',
                            ] },
                            { kind: 'note', text: 'HIPAA is always your responsibility. If you are unsure, it is best not to.' },
                            { kind: 'sub', text: 'Open it on another device' },
                            { kind: 'steps', items: [
                                'Tap Import Note.',
                                'Scan barcode, Upload image, or paste the code.',
                                'Tap Decode.',
                            ] },
                        ],
                    },
                    {
                        id: 'app-content',
                        title: 'Customize your content',
                        blocks: [
                            { kind: 'p', text: ['Open Settings ', { btn: 'chevron-right' }, ' App Content.'] },
                            { kind: 'list', items: [
                                'Plan: order tags and order sets. An order set adds a group of orders in one tap.',
                                'Text Templates: type a short trigger and it expands to the full text.',
                                'Provider Templates: note skeletons you apply in Blank Note.',
                            ] },
                            { kind: 'note', text: 'If you are loaned to another cluster, Template sources picks whose content you see.' },
                        ],
                    },
                ],
            },
            {
                id: 'knowledge-base',
                title: 'Training library',
                summary: 'medications, STP 8-68W13, 68W ICTL, TCCC, screeners, calculators, conversions, reference',
                blocks: [
                    { kind: 'p', text: 'Open Training. Search, or tap a category: Medications, STP 8-68W13, 68W ICTL, TCCC, the screeners, and the calculators.' },
                ],
                subsections: [
                    {
                        id: 'training-completions',
                        title: 'Log your training',
                        blocks: [
                            { kind: 'steps', items: [
                                'Open a task from STP 8-68W13.',
                                'Read the Conditions, Standards, and Performance Steps.',
                                ['Tap ', { btn: 'check' }, ' Log completion.'],
                            ] },
                            { kind: 'note', text: 'An assigned task shows Due or Overdue. When you log it, its calendar event changes to done.' },
                        ],
                    },
                ],
            },
        ],
    },
    {
        id: 'field-care',
        label: 'TC3',
        sections: [
            {
                id: 'tc3',
                title: 'TC3 card',
                summary: 'DD1380, casualty card, MARCH, vitals, tourniquet, injury, export, prolonged care',
                blocks: [
                    { kind: 'p', text: 'Tracks treatment and vitals over time, for prolonged field care.' },
                    { kind: 'steps', items: [
                        'Tap Add casualty details.',
                        'Tap Add mechanism and pick all that apply.',
                        'Tap the body diagram to mark injuries, treatments, and IV/IO.',
                        'Tap Add vital signs for each set. Each set is timestamped.',
                        ['Tap ', { btn: 'chevron-right' }, ' to export the note and barcode.'],
                    ] },
                ],
                subsections: [
                    {
                        id: 'tc3-card-detail',
                        title: 'Multiple casualties',
                        blocks: [
                            { kind: 'list', items: [
                                'New casualty adds a card.',
                                'Casualties lists every card. On a computer, the list is on the left.',
                                'Each row\'s menu has View note, Reset card, and Discard.',
                            ] },
                        ],
                    },
                    {
                        id: 'tc3-dictation',
                        title: 'Dictation',
                        blocks: [
                            { kind: 'p', text: 'Say or type what you did, for example "TQ left leg, GSW right arm, pulse carotid 84".' },
                            { kind: 'steps', items: [
                                ['Tap ', { btn: 'more-horizontal' }, ', then Dictation. On a computer, tap TC3 settings.'],
                                ['Tap ', { btn: 'mic' }, ' and speak, or type. Then stop or send.'],
                                'Check each item in the list.',
                                ['Tap ', { btn: 'check' }, ' to add the items to the card.'],
                            ] },
                            { kind: 'note', text: 'The first use downloads a speech model. Your voice never leaves the device.' },
                        ],
                    },
                ],
            },
            {
                id: 'medevac-9line',
                title: '9-line MEDEVAC',
                summary: 'medevac request, nine line, pickup, LZ, PZ, wartime, peacetime',
                blocks: [
                    { kind: 'p', text: 'Open it from the Training library, or from a PZ or LZ pin on the map. TC3 also builds one from your casualties.' },
                    { kind: 'steps', items: [
                        'Pick Wartime or Peacetime.',
                        'Tap a line and fill it. Use current location fills the pickup grid.',
                        'Tap Next line to continue, then Accept.',
                        'Review and export.',
                    ] },
                    { kind: 'note', text: 'From a map pin, line 1 is already filled.' },
                ],
            },
            {
                id: 'burn-calculator',
                title: 'Calculators',
                summary: 'burn, TBSA, rule of ten, parkland, heat category, WBGT, conversions',
                blocks: [
                    { kind: 'p', text: 'All calculators are in the Training library.' },
                    { kind: 'sub', text: 'Burn Assessment' },
                    { kind: 'steps', items: [
                        'Tap each burned region on the body diagram.',
                        'Enter the weight in pounds.',
                        'Read the Rule of Ten rate and the Parkland Formula volumes.',
                    ] },
                    { kind: 'sub', text: 'Others' },
                    { kind: 'list', items: [
                        'Heat Category: WBGT guidance.',
                        'Conversions.',
                    ] },
                ],
            },
        ],
    },
    {
        id: 'map',
        label: 'Map and Navigation',
        sections: [
            {
                id: 'map-overlays',
                title: 'Overlays',
                summary: 'map overlay, GPX, KML, Geo-PDF, MBTiles, import, share, basemap, 3D',
                blocks: [
                    { kind: 'p', text: 'An overlay is one set of pins, routes, and areas.' },
                    { kind: 'list', items: [
                        ['Create: tap ', { btn: 'plus' }, ' ', { btn: 'chevron-right' }, ' New overlay.'],
                        ['Import: tap ', { btn: 'more-horizontal' }, ' ', { btn: 'chevron-right' }, ' Import, then GPX/KML, Geo-PDF, or MBTiles.'],
                        'Find: tap Overlays on a phone. On a computer, the list is on the left.',
                        'Change the basemap or 3D view: tap Map type.',
                    ] },
                    { kind: 'p', text: 'Long-press an overlay to hide, rename, share, download, or delete it.' },
                    { kind: 'note', text: 'An overlay shared to you is read-only.' },
                ],
                subsections: [
                    {
                        id: 'offline-maps',
                        title: 'Offline maps',
                        blocks: [
                            { kind: 'steps', items: [
                                ['Open the overlay\'s ', { btn: 'more-horizontal' }, ' menu.'],
                                'Tap Download offline tiles. A green icon shows when it is ready.',
                            ] },
                            { kind: 'note', text: 'Remove offline tiles, in the same menu, frees the space.' },
                        ],
                    },
                ],
            },
            {
                id: 'map-waypoints',
                title: 'Pins, routes, and areas',
                summary: 'waypoint, drop pin, route, area, glyph, LZ, PZ, CCP, AXP, strip map, pace count, legs',
                blocks: [
                    { kind: 'p', text: ['Tap ', { btn: 'plus' }, ' ', { btn: 'chevron-right' }, ' New feature.'] },
                    { kind: 'list', items: [
                        'Drop pin: pick the symbol and tap the map.',
                        'Route: tap each point, then Save as route.',
                        'Area: tap at least three points, then Save as area.',
                    ] },
                    { kind: 'p', text: 'Open a feature and tap Edit to rename it, recolor it, or add notes.' },
                    { kind: 'list', items: [
                        'A route shows the distance and bearing of each leg, a pace count, and a Strip map PDF.',
                        'A PZ or LZ pin can Build a 9-line.',
                        'Add to tracking board makes the feature a station.',
                    ] },
                ],
            },
            {
                id: 'map-coordinates',
                title: 'Coordinates and measuring',
                summary: 'MGRS, UTM, lat long, grid, bearing, magnetic north, declination, measure, distance, terrain',
                blocks: [
                    { kind: 'list', items: [
                        'Read a point: press and hold the map. The card shows MGRS, UTM, and Lat / Lng. You can save it or navigate from it.',
                        ['Measure: tap ', { btn: 'plus' }, ' ', { btn: 'chevron-right' }, ' New feature ', { btn: 'chevron-right' }, ' Measure, then tap two points. It is not saved.'],
                    ] },
                    { kind: 'p', text: ['Tap ', { btn: 'more-horizontal' }, ' ', { btn: 'chevron-right' }, ' Settings to change the display:'] },
                    { kind: 'list', items: [
                        'Coordinate display: MGRS, UTM, or Lat/Lng.',
                        'Bearing reference: true, grid, or magnetic. Declination is handled for you.',
                        'MGRS grid, labels, and terrain layers such as contour lines, water, and roads.',
                    ] },
                ],
            },
        ],
    },
    {
        id: 'tracking',
        label: 'Tracking Board',
        sections: [
            {
                id: 'tracking-board',
                title: 'Track patients',
                summary: 'BRN, check in, CAC scan, acuity, move, en route, complete, comments, patient flow',
                blocks: [
                    { kind: 'p', text: 'Follows patients by Battle Roster Number through your unit\'s medical system. It is end-to-end encrypted.' },
                    { kind: 'sub', text: 'Check in' },
                    { kind: 'steps', items: [
                        ['Tap ', { btn: 'plus' }, ' Check in.'],
                        'Enter the BRN, or tap Scan a CAC.',
                        'Add a comment if useful. Tap Add another BRN for more than one.',
                        ['Tap ', { btn: 'check' }, '.'],
                    ] },
                    { kind: 'sub', text: 'Move' },
                    { kind: 'p', text: 'Long-press a card, or right-click on a computer.' },
                    { kind: 'list', items: [
                        'Cat I, Cat II, or Cat III: sets the acuity. Tap it again to clear it.',
                        'Move to…: puts them at a station.',
                        'Send to…: marks them en route. Then use Arrived, Redirect to…, or Cancel en route.',
                        'Complete: they stay on the board. Move them to reopen the entry.',
                    ] },
                    { kind: 'note', text: 'On a phone, you can also swipe a card. On a computer, drag the tinted cell to a column to move them, or to a column heading to send them en route.' },
                ],
                subsections: [
                    {
                        id: 'tracking-entries',
                        title: 'Edit an entry',
                        blocks: [
                            { kind: 'p', text: 'Open the card to correct the BRN or add comments, photos, and files. Then save.' },
                            { kind: 'note', text: 'The board holds the 200 most recent casualties. A repeat visit reads BRN (2), BRN (3), and so on.' },
                        ],
                    },
                    {
                        id: 'tracking-stations',
                        title: 'Set up stations',
                        blocks: [
                            { kind: 'p', text: 'Pending and Complete are standard. Your other stations come from the map.' },
                            { kind: 'steps', items: [
                                'On the map, open or add a feature.',
                                'Tap Edit and turn on Add to tracking board.',
                            ] },
                            { kind: 'note', text: 'Rename or remove a station on the map. Casualties at a removed station go back to Pending.' },
                        ],
                    },
                ],
            },
            {
                id: 'tracking-sharing',
                title: 'Share stations with other clusters',
                summary: 'send stations, receive stations, link clusters, supervisor',
                tier: 'supervisor',
                blocks: [
                    { kind: 'p', text: 'Sharing is off by default. One cluster sends and the other receives.' },
                    { kind: 'steps', items: [
                        ['Tap ', { btn: 'more-horizontal' }, ' and open the board settings.'],
                        'Turn on the cluster under Send stations to.',
                        'The other supervisor turns on your cluster under Receive stations from.',
                    ] },
                    { kind: 'note', text: 'Patients are shared upward only: a parent cluster sees patients below it. Every link in the chain must be on.' },
                ],
            },
        ],
    },
    {
        id: 'calendar',
        label: 'Calendar',
        sections: [
            {
                id: 'calendar-events',
                title: 'Calendar',
                summary: 'events, month, day, troops to task, import csv, export ics, appointment, schedule',
                blocks: [
                    { kind: 'image', src: 'calendar-month.png', srcMobile: 'calendar-month-mobile.png', alt: 'Calendar month view', caption: 'The month view.' },
                    { kind: 'p', text: 'Your cluster shares one calendar. The bottom bar switches between Month, Day, and Troops to Task.' },
                    { kind: 'sub', text: 'Add an event' },
                    { kind: 'steps', items: [
                        ['Tap ', { btn: 'plus' }, ' Add event, or long-press a day.'],
                        'Enter an Event title and pick a category.',
                        'Set the time. Add a sub-unit, location, equipment, or personnel if you need them.',
                        ['Tap ', { btn: 'check' }, ' to save. Your whole cluster sees it.'],
                    ] },
                    { kind: 'sub', text: 'Change an event' },
                    { kind: 'p', text: ['Open the event and tap ', { btn: 'more-horizontal' }, ': Edit, Move, Share to chat, Add to phone calendar, CONOP PDF, or Delete.'] },
                    { kind: 'note', text: 'CONOP PDF appears only when the event has a map overlay. A dispatched vehicle shows on the day its dispatch expires. Tap it to open the dispatch.' },
                ],
                subsections: [
                    {
                        id: 'troops-to-task',
                        title: 'Troops to Task',
                        blocks: [
                            { kind: 'image', src: 'troops-to-task.png', srcMobile: 'troops-to-task-mobile.png', alt: 'Troops to Task view', caption: 'Matching people to the day.' },
                            { kind: 'p', text: 'Each person has a lane and each column is one day. Events with nobody assigned sit in Unassigned.' },
                        ],
                    },
                    {
                        id: 'calendar-data',
                        title: 'Import, export, and filters',
                        blocks: [
                            { kind: 'p', text: ['Tap ', { btn: 'more-horizontal' }, ' in the calendar header.'] },
                            { kind: 'list', items: [
                                ['Data ', { btn: 'chevron-right' }, ' Import CSV. Download template gives you the columns.'],
                                ['Data ', { btn: 'chevron-right' }, ' Export .ics, or Export Troops-to-Task .csv.'],
                                'Settings: cluster and personnel filters on a phone, and category colors for supervisors.',
                            ] },
                        ],
                    },
                ],
            },
        ],
    },
    {
        id: 'supervisors',
        label: 'Supervisor',
        sections: [
            {
                id: 'clinic-management',
                title: 'Manage your cluster',
                summary: 'add member, roles, sub-units, roster, associate, invite code, loan, transfer, supervisor',
                tier: 'supervisor',
                blocks: [
                    { kind: 'p', text: 'Open Settings and tap your cluster under Clusters.' },
                ],
                subsections: [
                    {
                        id: 'cluster-add-members',
                        title: 'Add people',
                        blocks: [
                            { kind: 'steps', items: [
                                'In the Roster menu, tap Add member.',
                                'Enter their email and tap Next.',
                                'If they have an account, confirm to add them. If not, fill the New member form and tap Create and add.',
                            ] },
                            { kind: 'note', text: 'Someone in another cluster is moved to yours.' },
                        ],
                    },
                    {
                        id: 'cluster-personnel',
                        title: 'Edit people and sub-units',
                        blocks: [
                            { kind: 'list', items: [
                                'Tap a member to change their email, rank, roles, or sub-unit.',
                                'Their menu also holds Loans, Transfer, and Reset password. The app does not tell the user about a reset.',
                                ['Roster menu ', { btn: 'chevron-right' }, ' New sub-unit adds a platoon or squad. If you delete one, its members move to HQ / Unassigned.'],
                            ] },
                        ],
                    },
                    {
                        id: 'cluster-associate',
                        title: 'Associate clusters',
                        blocks: [
                            { kind: 'p', text: 'Associated clusters can message and loan people to each other.' },
                            { kind: 'list', items: [
                                ['Share yours: cluster menu ', { btn: 'chevron-right' }, ' Invite QR, Copy invite code, or Share QR image.'],
                                'Add theirs: Associate a cluster, then enter the code, scan the QR, or upload it.',
                            ] },
                        ],
                    },
                    {
                        id: 'soldier-loaning',
                        title: 'Loan or transfer people',
                        blocks: [
                            { kind: 'list', items: [
                                'Loans: lend a soldier to an associated cluster. Their home cluster does not change.',
                                'Transfer: changes the home cluster and ends all loans.',
                                'End loan: sends a loaned soldier home.',
                            ] },
                            { kind: 'note', text: 'If you are loaned out, pick the cluster you want to manage under Operating As, or in Settings.' },
                        ],
                    },
                ],
            },
            {
                id: 'team-readiness',
                title: 'Team readiness',
                summary: 'evaluate soldier, ICTL, GO, NO GO, schedule training, algorithms, coverage, supervisor',
                tier: 'supervisor',
                blocks: [
                    { kind: 'p', text: 'Supervisors get two more views in Training: Training for ICTL coverage, and Algorithms for algorithm history.' },
                    { kind: 'steps', items: [
                        'Pick a person from the personnel list. On a phone, tap Personnel.',
                        'Tap a subject area, then a task.',
                        'Tap Evaluate Soldier or Schedule Training.',
                        'Evaluate the steps, then tap Submit evaluation.',
                    ] },
                    { kind: 'note', text: 'Some items are not complete until their prerequisite tasks are complete. For algorithms, the Soldier must read the algorithm.' },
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
                title: 'Messages',
                summary: 'chat, contacts, QR code, user code, email, voice call, video call, notes to self',
                blocks: [
                    { kind: 'image', src: 'messaging.png', srcMobile: 'messaging-mobile.png', alt: 'Messaging conversation', caption: 'A conversation.' },
                    { kind: 'p', text: 'Messages are end-to-end encrypted. Your cluster and its associated clusters are already in your contacts.' },
                    { kind: 'steps', items: [
                        ['Tap ', { btn: 'plus' }, ' New.'],
                        'Pick a person, or tap Add to use a QR code, email, or user code.',
                    ] },
                    { kind: 'list', items: [
                        'Tap the call buttons at the top of a conversation for voice or video.',
                        'Pick your own Notes row for a private thread with yourself.',
                    ] },
                    { kind: 'note', text: 'You cannot message someone who has never logged in.' },
                ],
                subsections: [
                    {
                        id: 'messaging-media',
                        title: 'Photos, files, and voice notes',
                        blocks: [
                            { kind: 'list', items: [
                                ['Tap ', { btn: 'plus' }, ' to send a photo, file, event, map, property item, or template. Files can be up to 25 MB.'],
                                ['Tap ', { btn: 'mic' }, ' to record a voice note.'],
                                'Long-press a message to reply, copy, save, edit, forward, or delete.',
                            ] },
                            { kind: 'note', text: 'Photos are compressed. Turn on Send original for full quality.' },
                            { kind: 'note', text: 'Attachments are removed after 21 days. Save what you need to keep.' },
                        ],
                    },
                    {
                        id: 'message-groups',
                        title: 'Groups',
                        blocks: [
                            { kind: 'steps', items: [
                                ['Tap New ', { btn: 'chevron-right' }, ' New Group.'],
                                'Enter a name and pick the members.',
                                'Tap Create Group.',
                            ] },
                            { kind: 'p', text: ['Tap ', { btn: 'info' }, ' Group info to leave. A primary member can also rename it, add members, or purge it.'] },
                        ],
                    },
                ],
            },
            {
                id: 'outside-contacts',
                title: 'Outside contacts',
                summary: 'no account, link, passphrase, unit code, event request, call, message, approve, decline',
                blocks: [
                    { kind: 'image', src: 'outside-contacts.png', srcMobile: 'outside-contacts-mobile.png', alt: 'Outside contact link', caption: 'A published line.' },
                    { kind: 'p', text: 'People without an account can reach your cluster with a link and a passphrase.' },
                    { kind: 'sub', text: 'What they do' },
                    { kind: 'steps', items: [
                        'Open the link or scan the QR.',
                        'Enter the passphrase.',
                        'Pick Event request, Call, or Message.',
                    ] },
                    { kind: 'sub', text: 'What you do' },
                    { kind: 'p', text: 'Requests arrive in your cluster\'s conversation in Messages. Open the menu on an event request:' },
                    { kind: 'list', items: [
                        'Approve and create event.',
                        'Decline and remove request.',
                        'Email requester. The app never emails them for you.',
                    ] },
                ],
            },
            {
                id: 'on-call',
                title: 'On-call lines',
                summary: 'mint a line, passcode, QR, roster, on duty, rotate, channels, supervisor',
                tier: 'supervisor',
                blocks: [
                    { kind: 'image', src: 'on-call.png', srcMobile: 'on-call-mobile.png', alt: 'On-call roster', caption: 'The on-call roster.' },
                    { kind: 'p', text: 'A line is one published way in, with its own QR, passphrase, and duty roster. Find it under Outside contact in your cluster settings or Messaging settings.' },
                    { kind: 'steps', items: [
                        'Tap Mint a line. If you have one already, tap Add line.',
                        'Enter a name and passphrase, or tap Random.',
                        'Pick who it reaches under Routing, and turn on the channels.',
                        'Tap Mint.',
                        'Share the URL or QR. Send the passphrase separately.',
                    ] },
                    { kind: 'sub', text: 'Who is on duty' },
                    { kind: 'p', text: 'Turn on Calls or Text messaging. Then tap the On-call row and toggle each person.' },
                    { kind: 'note', text: 'If you rotate the passcode, the old QR stops working. If you delete the line, you must mint a new one.' },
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
                title: 'Property book',
                summary: 'items, locations, rooms, serial number, consumable, durable, sensitive, expiry, split, merge, expend',
                blocks: [
                    { kind: 'p', text: 'Items live in locations that you build to match your footprint.' },
                    { kind: 'sub', text: 'Add a location' },
                    { kind: 'steps', items: [
                        ['Tap ', { btn: 'plus' }, ' ', { btn: 'chevron-right' }, ' New Location.'],
                        'Enter the name. To put a room in a building, pick the building as Parent location.',
                        ['Tap ', { btn: 'check' }, '.'],
                    ] },
                    { kind: 'sub', text: 'Add an item' },
                    { kind: 'steps', items: [
                        ['Tap ', { btn: 'plus' }, ' ', { btn: 'chevron-right' }, ' New Item.'],
                        'Enter the name, NSN, LIN, and class.',
                        'Set a quantity, or turn on Track individually for serial numbers.',
                        'Pick a location. Add a holder or expiry date if you need one.',
                        ['Tap ', { btn: 'check' }, '.'],
                    ] },
                    { kind: 'sub', text: 'Item menu' },
                    { kind: 'list', items: [
                        'Quantity: split, move, merge, or expend.',
                        'PMCS and Share to chat.',
                        'Logistics: Mark as mine, Print label, Enroll Visual ID, and Stage for turn-in.',
                    ] },
                ],
                subsections: [
                    {
                        id: 'property-scan',
                        title: 'Scan, labels, and import',
                        blocks: [
                            { kind: 'list', items: [
                                'Scan: tap Camera and point it at a label. You can view the item on the map or expend it.',
                                'No label: use Enroll Visual ID on the item, then Match by sight.',
                                [{ btn: 'more-horizontal' }, ' ', { btn: 'chevron-right' }, ' Print labels, for address or file-folder stock.'],
                                [{ btn: 'more-horizontal' }, ' ', { btn: 'chevron-right' }, ' Import CSV or hand receipt. It takes a GCSS-Army hand receipt PDF.'],
                                [{ btn: 'more-horizontal' }, ' ', { btn: 'chevron-right' }, ' Export CSV.'],
                            ] },
                            { kind: 'note', text: 'An import merges. It never wipes the book.' },
                        ],
                    },
                ],
            },
            {
                id: 'property-vehicles',
                title: 'Vehicles',
                summary: 'PMCS, dispatch, 5988E, 5987, fault, odometer, mileage, operator, TC',
                blocks: [
                    { kind: 'p', text: 'Add a vehicle as a New Location with its Type set to Vehicle. Put the bumper number in the name.' },
                    { kind: 'sub', text: 'Dispatch' },
                    { kind: 'steps', items: [
                        ['Open the vehicle\'s menu ', { btn: 'chevron-right' }, ' Dispatch.'],
                        'Set the expiry, odometer, operator, and TC.',
                        'Tap Dispatch.',
                        'When it returns, open Dispatch again, enter the odometer, and tap Return.',
                    ] },
                    { kind: 'sub', text: 'PMCS' },
                    { kind: 'steps', items: [
                        ['Open the vehicle\'s menu ', { btn: 'chevron-right' }, ' PMCS.'],
                        'Enter the mileage, fuel, and operator.',
                        'Add each fault under Report a fault.',
                        'Tap Record PMCS.',
                        ['Later, tap ', { btn: 'x' }, ' on a fault to mark it corrected.'],
                    ] },
                    { kind: 'note', text: 'You can scan the paper form into either one.' },
                ],
            },
            {
                id: 'property-accountability',
                title: 'Hand receipts',
                summary: 'primary hand receipt, authorized, shortage annex, DA 2062, DA 3161, turn-in, DD 1750, sub hand receipt',
                blocks: [
                    { kind: 'p', text: 'Find Cluster Hand Receipt above your zones. On a phone, tap Locations first.' },
                ],
                subsections: [
                    {
                        id: 'authorized-items',
                        title: 'Authorized items and shortages',
                        blocks: [
                            { kind: 'steps', items: [
                                'Open Cluster Hand Receipt.',
                                ['Tap ', { btn: 'more-horizontal' }, ' ', { btn: 'chevron-right' }, ' Add authorized item, or Import CSV or hand receipt.'],
                                'Pick a LIN, or make a new one.',
                                'Enter the role, product, NSN, and authorized quantity. Then save.',
                            ] },
                            { kind: 'list', items: [
                                'On hand counts itself from stock with the same LIN and NSN.',
                                ['The Short tab lists what you are missing. ', { btn: 'more-horizontal' }, ' ', { btn: 'chevron-right' }, ' DA 2062 shortage annex prints it.'],
                                'Custom item (wishlist) is for stock you want but are not signed for.',
                            ] },
                            { kind: 'note', text: 'If you delete a LIN, its items stay on hand under Unassigned.' },
                        ],
                    },
                    {
                        id: 'da2062-hand-receipts',
                        title: 'Sign property out (DA 2062)',
                        blocks: [
                            { kind: 'steps', items: [
                                ['Tap ', { btn: 'plus' }, ' ', { btn: 'chevron-right' }, ' New DA 2062.'],
                                'Pick who signs for it, inside or outside your cluster.',
                                'Pick the items and quantities.',
                                'Tap Sign out. They sign on the screen.',
                            ] },
                            { kind: 'p', text: ['To return items: Sign-outs ', { btn: 'chevron-right' }, ' the receipt\'s menu ', { btn: 'chevron-right' }, ' Sign in. Use Edit to correct an open receipt.'] },
                            { kind: 'note', text: 'Signed-out items stay on your book. Sub Hand Receipts shows what each member holds.' },
                        ],
                    },
                    {
                        id: 'da3161-turnin',
                        title: 'Turn property in (DA 3161)',
                        blocks: [
                            { kind: 'steps', items: [
                                ['Open the item\'s menu ', { btn: 'chevron-right' }, ' Logistics ', { btn: 'chevron-right' }, ' Stage for turn-in.'],
                                'Staged items collect in Pending Turn-In.',
                                'At the depot, open Sign-outs and tap Complete turn-in.',
                            ] },
                            { kind: 'note', text: 'Staged items read short. Delete a pending turn-in to put every item back.' },
                        ],
                    },
                    {
                        id: 'dd1750',
                        title: 'Packing list (DD 1750)',
                        blocks: [
                            { kind: 'steps', items: [
                                ['Open a location\'s menu ', { btn: 'chevron-right' }, ' DD 1750.'],
                                'Enter who packed it and who reviewed it.',
                                'Tap Create.',
                            ] },
                        ],
                    },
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

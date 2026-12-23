export interface ReleaseNoteTypes {
    version: string;
    date?: string;
    type: 'bug' | 'added' | 'changed' | 'planned' | 'started'
    text?: string,
    explain?: string
    tier?: 'medic' | 'supervisor'
    sectionId?: string
    video?: string
}

export const ReleaseNotes: ReleaseNoteTypes[] = [
    { version: '2.8.1.6', type: 'bug', sectionId: 'tracking-board', text: 'scan for BRN simplified hopefully works on android now' },
    { version: '2.8.1.6', type: 'added', sectionId: 'team-readiness', text: 'ICTL 2, some of 4' },
    { version: '2.8.1.6', type: 'added', sectionId: 'tracking-board', text: 'Tracking board now has acuity you can select with badges so you can triage' },
    { version: '2.8.1.6', type: 'added', sectionId: 'tc3', video: 'tc3', text: 'TC3 dictation. Uses a local LLM to parse what you say into the card. Ex: TQ L leg GSW R arm pulse carotid 84 = quicker documentation on your TC3 card. Voice never leaves your device; at current downloads from huggingface - future will port from R2.' },
    { version: '2.8.1.6', type: 'added', sectionId: 'writing-notes', text: 'note seeds now populate as chips so you know what was recommended. editable.' },
    { version: '2.8.1.6', type: 'bug', sectionId: 'writing-notes', text: 'note viewer not parsing complete algorithm. fixed.' },
    { version: '2.8.1.5', type: 'bug', sectionId: 'getting-around', text: 'non-supervisor users dd689 send in app button was broke. fixed.' },
    { version: '2.8.1.5', type: 'bug', sectionId: 'getting-around', text: 'iOS 26.1 webkit bug moved the viewport down. Radford could not see anything.' },
    { version: '2.8.1.5', type: 'bug', sectionId: 'app-content', text: 'Auto-fill notes fill as variables so you know what got put in. You can turn these on in your settings, app content.' },
    { version: '2.8.1.5', type: 'added', sectionId: 'tracking-board', text: 'improved open sync and notification types so you can be aware of what is happening in your group' },
    { version: '2.8.1.5', type: 'bug', sectionId: 'team-readiness', text: 'finalizing grading scope and excluding provider roles from statistics' },
    { version: '2.8.1.5', type: 'changed', sectionId: 'messaging', text: 'messaging sound update' },
    { version: '2.8.1.5', type: 'changed', sectionId: 'property-book', text: 'improved edit canvas with proper tap targets' },
    { version: '2.8.1.4', type: 'bug', sectionId: 'app-content', text: 'Auto-fill notes updated content for easy editing variables' },
    { version: '2.8.1.4', type: 'added', sectionId: 'property-book', text: 'MEDOs can import their PDF hand receipt. One file, choose locations. Mass upload.' },
    { version: '2.8.1.4', type: 'bug', sectionId: 'map-overlays', text: 'DHA/NIPR doesn\'t cold-load vector images. Switched to raster' },
    { version: '2.8.1.4', type: 'bug', text: 'DHA/NIPR doesn\'t do tap targets normally. In progress patch (property canvas, drag and drop in the note / map)' },
    { version: '2.8.1.4', type: 'added', sectionId: 'writing-notes', text: 'You can now modify or add algorithm from blank note' },
    { version: '2.8.1.4', type: 'changed', sectionId: 'team-readiness', text: 'Training Simplification' },
    { version: '2.8.1.4', type: 'bug', sectionId: 'clinic-management', text: 'Cold load pulled server data in loop. Fixed' },
    { version: '2.8.1.4', type: 'bug', sectionId: 'working-offline', text: 'DHA wifi on personal device kept wiping the cache when kind of connected. Fixed' },
    { version: '2.8.1.4', type: 'started', sectionId: 'property-book', text: 'Algorithm PMCS your vehicle in property.' },
    { version: '2.8.1.3', type: 'bug', sectionId: 'messaging', text: 'simplified tracking board filter errored the vault sync (deletes). Additional fix for pending initial message remaining shown as pending' },
    { version: '2.8.1.3', type: 'changed', sectionId: 'getting-around', text: 'text-template simplification. Consolidated to primitive' },
    { version: '2.8.1.3', type: 'changed', sectionId: 'getting-around', text: 'plan tags are only cluster-wide for simplification. Users still can add them, but as shared with cluster.' },
    { version: '2.8.1.3', type: 'bug', sectionId: 'getting-around', text: 'iOS viewport with keyboard error.' },
    { version: '2.8.1.2', type: 'bug', sectionId: 'getting-around', text: 'android device safe zones got cut off. repaired.' },
    { version: '2.8.1.2', type: 'bug', sectionId: 'messaging', text: 'share 689 encrypted payload to email. simplified steps' },
    { version: '2.8.1.2', type: 'bug', sectionId: 'tracking-board', text: 'loan clinic filter. now remains home clinic.' },
    { version: '2.8.1.2', type: 'bug', sectionId: 'tracking-board', text: 'android scan CAC failed. updated barcode reader should include android devices now.' },
    { version: '2.8.1.1', type: 'started', sectionId: 'getting-around', text: 'supervisor and knowledge base re-design' },
    { version: '2.8.1.1', type: 'bug', sectionId: 'messaging', text: 'Auto-assigned UIC users never got a vault because they bypassed that. Fixed it.' },
    { version: '2.8.1.1', type: 'changed', sectionId: 'getting-around', text: 'Brand new navigation. Now you can swap back and forth via the menu. Messages is now in the left (mobile)' },
    { version: '2.8.1.1', type: 'changed', sectionId: 'getting-around', text: 'Map got a fresh update - take a look. You can now fully customize the land features you want there' },
    { version: '2.8.1.1', type: 'changed', sectionId: 'getting-around', text: 'Property got a new look too.' },
    { version: '2.8.0.2', type: 'added', sectionId: 'writing-notes', text: 'Seeded Note via algorithm choices. Toggle this on in the settings and your note will be pre-filled with your algorithm choices' },
    { version: '2.8.0.2', type: 'bug', sectionId: 'writing-notes', text: 'Edit in Provider actually works now guys' },
    { version: '2.8.0.2', type: 'bug', sectionId: 'outside-contacts', text: 'Outside contacts encrypt file send fixed.' },
    { version: '2.7.8.1', type: 'changed', sectionId: 'getting-around', text: 'The User Guide moved out of Settings into the side navigation, next to Settings. Desktop: Ctrl+Alt+G.' },
    { version: '2.7.8.1', type: 'added', sectionId: 'messaging-media', text: 'Send files in chat: any type up to 25 MB, encrypted on your device. Photos can be sent at original quality. Attachments expire after 21 days.' },
    { version: '2.7.7.5', type: 'changed', sectionId: 'tracking-board', text: 'BRN input primitive changed' },
    { version: '2.7.7.5', type: 'changed', sectionId: 'tracking-board', text: 'Tracking board added to the mission overview widgets' },
    { version: '2.7.7.5', type: 'added', sectionId: 'tracking-board', text: 'Tracking Board: follow from POI to disposition. Updated to include map sharing across clusters so you can track at echelon. Item exp after 30 days' },
    { version: '2.7.6.2', type: 'added', sectionId: 'writing-notes', text: 'save draft notes encrypted locally on device' },
    { version: '2.7.6.2', type: 'changed', sectionId: 'messaging', text: 'Messaging rebuilt for reliability: delivered once to your secure vault for your devices to reduce data consumption and improve reliability' }
]

// Utilities/bodyRegionMap.ts
// Maps SVG body diagram coordinates to anatomical regions and treatment suggestions.
// Coordinates are percentages (0-100) within the combined 600x512 SVG viewBox.

import type { BodyRegion, TreatmentCategory, InjuryType } from '../Types/TC3Types'
import { regionAtPoint, regionCenterPct } from '../Components/TC3/tc3FigureGeometry'

/** Map a click position (% coords within combined viewBox) to an anatomical body region. */
export function getBodyRegion(x: number, y: number): BodyRegion | '' {
    return regionAtPoint(x, y)
}

/** Return treatment categories relevant to a body region (soft suggestion — superset). */
export function getSuggestedTreatments(region: BodyRegion | ''): TreatmentCategory[] {
    if (!region) return ['hemostatic', 'other']

    const isExtremity = region.includes('upper-arm') || region.includes('forearm')
        || region.includes('hand') || region.includes('upper-leg')
        || region.includes('lower-leg') || region.includes('foot')

    const isChest = region === 'chest-left' || region === 'chest-right'
        || region === 'back-upper'

    const isJunctional = region.startsWith('shoulder') || region.startsWith('pelvis')
        || region === 'genitalia'

    if (isExtremity || isJunctional) return ['tourniquet', 'hemostatic']
    if (isChest) return ['chestSeal', 'needleDecomp', 'hemostatic']
    return ['hemostatic', 'other']
}

/**
 * Hard-scope the treatment options a body-pin should OFFER, by region × injury type.
 * Unlike getSuggestedTreatments (a soft superset for sort order), this is the actual
 * allow-list rendered in the marker popover — a head laceration never offers a
 * tourniquet or needle decomp. Returns the four UI-selectable MARCH categories.
 * When the region is unknown ('') we can't scope safely, so allow all.
 */
export function getValidTreatments(
    region: BodyRegion | '',
    injuries: InjuryType[] = [],
): TreatmentCategory[] {
    if (!region) return ['tourniquet', 'hemostatic', 'chestSeal', 'needleDecomp']

    const isExtremity = region.includes('upper-arm') || region.includes('forearm')
        || region.includes('hand') || region.includes('upper-leg')
        || region.includes('lower-leg') || region.includes('foot')

    const isThorax = region === 'chest-left' || region === 'chest-right' || region === 'back-upper'

    const isJunctional = region.startsWith('shoulder') || region.startsWith('pelvis')
        || region === 'genitalia'

    // Tourniquet only makes sense on a limb (extremity hemorrhage / amputation).
    const allowed = new Set<TreatmentCategory>(['hemostatic'])
    if (isExtremity || isJunctional) allowed.add('tourniquet')
    if (isThorax) { allowed.add('chestSeal'); allowed.add('needleDecomp') }

    // Burns are dressed, not tourniqueted — drop TQ for an isolated burn.
    if (injuries.length > 0 && injuries.every(i => i === 'burn')) allowed.delete('tourniquet')

    return ['tourniquet', 'hemostatic', 'chestSeal', 'needleDecomp'].filter(t =>
        allowed.has(t as TreatmentCategory)) as TreatmentCategory[]
}

const REGION_LABELS: Record<string, string> = {
    'head-front': 'Head (Front)',
    'head-back': 'Head (Back)',
    'neck-front': 'Neck (Front)',
    'neck-back': 'Neck (Back)',
    'shoulder-left-front': 'L Shoulder (Front)',
    'shoulder-right-front': 'R Shoulder (Front)',
    'shoulder-left-back': 'L Shoulder (Back)',
    'shoulder-right-back': 'R Shoulder (Back)',
    'chest-left': 'L Chest',
    'chest-right': 'R Chest',
    'abdomen': 'Abdomen',
    'genitalia': 'Genitalia',
    'back-upper': 'Upper Back',
    'back-lower': 'Lower Back',
    'pelvis-left-front': 'L Pelvis (Front)',
    'pelvis-right-front': 'R Pelvis (Front)',
    'pelvis-left-back': 'L Pelvis (Back)',
    'pelvis-right-back': 'R Pelvis (Back)',
    'upper-arm-left-front': 'L Upper Arm (Front)',
    'upper-arm-right-front': 'R Upper Arm (Front)',
    'upper-arm-left-back': 'L Upper Arm (Back)',
    'upper-arm-right-back': 'R Upper Arm (Back)',
    'forearm-left-front': 'L Forearm (Front)',
    'forearm-right-front': 'R Forearm (Front)',
    'forearm-left-back': 'L Forearm (Back)',
    'forearm-right-back': 'R Forearm (Back)',
    'hand-left-front': 'L Hand (Front)',
    'hand-right-front': 'R Hand (Front)',
    'hand-left-back': 'L Hand (Back)',
    'hand-right-back': 'R Hand (Back)',
    'upper-leg-left-front': 'L Thigh (Front)',
    'upper-leg-right-front': 'R Thigh (Front)',
    'upper-leg-left-back': 'L Thigh (Back)',
    'upper-leg-right-back': 'R Thigh (Back)',
    'lower-leg-left-front': 'L Lower Leg (Front)',
    'lower-leg-right-front': 'R Lower Leg (Front)',
    'lower-leg-left-back': 'L Lower Leg (Back)',
    'lower-leg-right-back': 'R Lower Leg (Back)',
    'foot-left-front': 'L Foot (Front)',
    'foot-right-front': 'R Foot (Front)',
    'foot-left-back': 'L Foot (Back)',
    'foot-right-back': 'R Foot (Back)',
}

/** Human-readable label for a body region. */
export function getRegionLabel(region: BodyRegion | ''): string {
    if (!region) return ''
    return REGION_LABELS[region] ?? region
}

/** Center coordinates (x%, y%) of a body region on the figure. */
export function getRegionCenter(region: BodyRegion | ''): { x: number; y: number } | null {
    return regionCenterPct(region)
}

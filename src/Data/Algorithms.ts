import type { AlgorithmType, dispositionType } from "../Types/AlgorithmTypes";
import { medList } from "./MedData";
import { GAD7, PHQ2, MACE2 } from "./SpecTesting";

// disposition types. text updated if required.
export const Disposition: dispositionType[] = [
    {
        type: "CAT I",
        text: "Provider Now"
    },
    {
        type: "CAT II",
        text: "AEM Now"
    },
    {
        type: "CAT III",
        text: "Treatment Protocol and RTD"
    },
    {
        type: "CAT IV",
        text: "Referral"
    },
    {
        type: "OTHER",
        text: ""
    }
]

export const Algorithm: AlgorithmType[] = [
    {
        id: "A-1",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Shortness of Breath", noteTag: { target: 'hpi' } },
                    { text: "Stridor", noteTag: { target: 'pe', findingKey: 'noStridor', abnormalKey: 'stridor' } },
                    { text: "Deviated Uvula", noteTag: { target: 'pe', findingKey: 'symmetricMidlineUvula', abnormalKey: 'uvularDeviation' } },
                    { text: "Drooling/ Trouble Swallowing", noteTag: { target: 'pe', findingKey: 'noDrooling', abnormalKey: 'drooling' } },
                    { text: "Stiff Neck", noteTag: { target: 'hpi' } }
                ],
                answerOptions: []
            },
            {
                text: "Are red flags present?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            Disposition[0]
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['peritonsillar abscess', 'upper airway obstruction'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as "Provider Now." One-sided severe sore throat with fever, trouble swallowing as shown by drooling, uvula displacement, hoarseness (hot potato voice), trismus (lock jaw), and enlarged, tender tonsils are signs of a deep neck space infection like a peritonsillar abscess. Shortness of breath and stridor are signs of upper airway obstruction due to severe pharyngeal inflammation.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Symptoms > 10 days", noteTag: { target: 'hpi', duration: '> 10 days' } },
                    { text: "Immunosuppression", noteTag: { target: 'hpi', label: 'being immunosuppressed' } },
                    { text: "Inhaled steroid", noteTag: { target: 'hpi', label: 'taking inhaled steroid' } },
                    { text: "Fever > 48 hours", noteTag: { target: 'hpi', label: 'fever', duration: '> 48 hours' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Symptoms greater than 10 days, immunosuppression, inhaled steroid medications are related to diseases that are unlikely to go away without treatment. Hoarseness longer than 2 weeks requires a full laryngeal exam.'
                            }
                        ],
                        disposition: [
                            Disposition[1]
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "How many of the following apply?",
                type: "count",
                questionOptions: [
                    { text: "Fever > 100.4 F (refer to supervising medical provider", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "No Cough", noteTag: { target: 'hpi', label: 'cough', invert: true } },
                    { text: "Tonsillar Exudate", noteTag: { target: 'pe', findingKey: 'noTonsillarExudate', abnormalKey: 'tonsillarExudate' } },
                    { text: "Swollen anterior cervical nodes", noteTag: { target: 'pe', findingKey: 'noLymphadenopathy', abnormalKey: 'cervicalLad' } }
                ],
                answerOptions: [
                    {
                        text: "3+ Centor",
                        decisionMaking: [
                        ],
                        disposition: [],
                        next: [4, 5],
                        selectAll: true
                    },
                    {
                        text: "0-2 CENTOR",
                        disposition: [{ ...Disposition[2], modifier: 'Screen Cold Sx Ear pain if present', screenRefs: [{ id: 'A-3', label: 'Cold Symptoms' }, { id: 'A-2', label: 'Ear Pain' }, { id: 'L-13', label: 'COVID-19' }] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['viral infection'],
                                text: 'Other protocols. Sore throat and hoarseness that are associated with a virus should be treated with minor-care. The other symptoms should be treated according to their associated protocols. See COVID-19 L-13.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Salt water gargles and drink warm fluids for inflammation. Return if not improving in 3 days or immediately if worsening symptoms or Red Flags',
                                    medFind: [
                                        { ...medList[8] },
                                        { ...medList[0] },
                                        { ...medList[23] }
                                    ],
                                    planInstructions: [
                                        'encourage adequate hydration',
                                        'rest',
                                        'avoid irritants'
                                    ],
                                    planOrders: { followUp: ['3 days if no improvement'] }
                                }
                            },
                            {
                                type: 'mcp',
                                ddx: ['sore throat'],
                                text: 'A sore throat is often due to a viral infection. Minor-care consist of pain control, measures to decrease inflammation, getting plenty of rest and drinking plenty of fluids (water). Return for signs of the infection getting worse or progressing.',
                            },
                            {
                                type: 'mcp',
                                ddx: ['hoarseness'],
                                text: 'Hoarseness is often due to a virus or irritant. Minor-care consists of resting the vocal cords and avoidance of irritants (cigarette smoking, yelling, heartburn, post-nasal drip). This is a good opportunity to discuss the negative effects of tobacco use and encourage the Soldier to quit using tobacco, if applicable.',
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Collect the following labs",
                type: "action",
                questionOptions: [
                    { text: 'Rapid Strep + Culture Test (barracks, positive close contact, immunosuppressed contact, h/o ARF)' }
                ],
                answerOptions: []
            },
            {
                text: "What is the test result?",
                type: "choice",
                questionOptions: [
                ],
                answerOptions: [
                    {
                        text: "Positive",
                        noteResult: 'Rapid strep test positive.',
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['Streptococcal Infection'],
                                text: '4 questions that look at the chance of having a Group A Streptococcal (GAS) infection. If 3 of the questions are positive, there is 32% chance of having GAS and a rapid antigen test (RADT) should be performed. The RADT is effective for ruling out GAS in adults but some Soldiers with GAS are missed. Culture test is performed when the RADT is negative and Soldiers or their contacts are at higher risk for complications from a GAS infection. Culture generally takes 24-48 hours for the results to return.',
                                ancillaryFind: [
                                    {
                                        type: 'lab',
                                        modifier: 'rapid strep'
                                    }
                                ]
                            }
                        ],
                        disposition: [
                            Disposition[1]
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "Negative",
                        noteResult: 'Rapid strep test negative.',
                        disposition: [{ ...Disposition[2], modifier: 'Screen Cold Sx, Ear Pain if present', screenRefs: [{ id: 'A-3', label: 'Cold Symptoms' }, { id: 'A-2', label: 'Ear Pain' }, { id: 'L-13', label: 'COVID-19' }] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['viral infection'],
                                text: 'Other protocols. Sore throat and hoarseness that are associated with a virus should be treated with minor-care. The other symptoms should be treated according to their associated protocols. See COVID-19 L-13.',
                                ancillaryFind: [
                                    {
                                        type: 'lab',
                                        modifier: 'rapid strep'
                                    }
                                ],
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Salt water gargles and drink warm fluids for inflammation. Return if not improving in 3 days or immediately if worsening symptoms or Red Flags',
                                    medFind: [
                                        { ...medList[8] },
                                        { ...medList[0] },
                                        { ...medList[23] }
                                    ],
                                    planInstructions: [
                                        'encourage adequate hydration',
                                        'rest',
                                        'avoid irritants'
                                    ],
                                    planOrders: { followUp: ['3 days if no improvement'] }
                                }
                            },
                            {
                                type: 'mcp',
                                ddx: ['sore throat'],
                                text: 'A sore throat is often due to a viral infection. Minor-care consist of pain control, measures to decrease inflammation, getting plenty of rest and drinking plenty of fluids (water). Return for signs of the infection getting worse or progressing.',
                            },
                            {
                                type: 'mcp',
                                ddx: ['hoarseness'],
                                text: 'Hoarseness is often due to a virus or irritant. Minor-care consists of resting the vocal cords and avoidance of irritants (cigarette smoking, yelling, heartburn, post-nasal drip). This is a good opportunity to discuss the negative effects of tobacco use and encourage the Soldier to quit using tobacco, if applicable.',
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "A-2",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Stiff Neck AND Fever", noteTag: [{ target: 'hpi', label: 'stiff neck' }, { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' }] },
                    { text: "Posterior ear pain and/or mastoid erythema", noteTag: [{ target: 'hpi', label: 'posterior ear pain' }, { target: 'pe', findingKey: 'mastoidNontender', abnormalKey: 'mastoidErythema' }] }
                ],
                answerOptions: []
            },
            {
                text: "Are red flags present?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['meningitis', 'mastoiditis'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” A stiff neck and fever are signs of meningitis, and all Soldiers with signs of meningitis should be seen by a privileged provider as soon as possible. Mastoid symptoms can be a sign of mastoiditis.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Severe Ear pain", noteTag: { target: 'hpi', label: 'severe ear pain' } },
                    { text: "Ear drainage", noteTag: { target: 'hpi', label: 'ear drainage' } },
                    { text: "Fever", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        next: [3, 4],
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        next: 5,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Perform an otoscope exam (both ears).",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Are there TM symptoms, or concern for Mod-Severe Otitis Externa?",
                type: "choice",
                questionOptions: [
                    { text: "TM redness", noteTag: { target: 'pe', findingKey: 'tmIntact', abnormalKey: 'tmErythema' } },
                    { text: "TM opacification", noteTag: { target: 'pe', findingKey: 'tmIntact', abnormalKey: 'tmOpacification' } },
                    { text: "TM bulging", noteTag: { target: 'pe', findingKey: 'tmIntact', abnormalKey: 'tmBulging' } },
                    { text: "TM immobility", noteTag: { target: 'pe', findingKey: 'tmMobile', abnormalKey: 'tmImmobile' } },
                    { text: "TM rupture", noteTag: { target: 'pe', findingKey: 'tmIntact', abnormalKey: 'tmPerforation' } },
                    { text: "Ear canal redness", noteTag: { target: 'pe', findingKey: 'eacClear', abnormalKey: 'eacErythema' } },
                    { text: "Ear canal swelling", noteTag: { target: 'pe', findingKey: 'eacClear', abnormalKey: 'canalEdema' } },
                    { text: "Ear canal tenderness", noteTag: { target: 'pe', findingKey: 'pinnaNormalNontender', abnormalKey: 'tragalTenderness' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['otitis media', 'moderate to severe otitis externa'],
                                text: 'Signs of infection. All Soldiers with otitis media or moderate to severe otitis externa should be evaluated by a privileged provider to be considered for antibiotics.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        next: 5,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Vertigo", noteTag: { target: 'hpi' } },
                    { text: "Going on for > 7 days", noteTag: { target: 'hpi', duration: '> 7 days' } },
                    { text: "Decreased hearing", noteTag: { target: 'hpi', label: 'decreased hearing' } },
                    { text: "Foreign body in ear", noteTag: { target: 'hpi', label: 'foreign body sensation in ear' } },
                    { text: "Visual trauma to ear", noteTag: { target: 'pe', findingKey: 'pinnaNormalNontender', abnormalKey: 'externalEarTrauma' } }],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'DP2. Vertigo requires an internal ear evaluation. Longer timeline and decreased hearing can be signs of a complication from an ear infection or alternate cause requiring a qualified provider evaluation.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        next: [6, 7],
                        selectAll: false
                    }
                ]
            },
            {
                text: "Check for TMJ inflammation",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Is there TMJ Inflammation?",
                type: "choice",
                questionOptions: [
                    { text: "TMJ inflammation", noteTag: { target: 'pe', findingKey: 'tmjNontender', abnormalKey: 'tmjInflammation' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[2], modifier: 'screen cold sx, sore throat if present', screenRefs: [{ id: 'A-3', label: 'Cold Symptoms' }, { id: 'A-1', label: 'Sore Throat' }] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Mild otitis externa, temporal-mandibular joint (TMJ) dysfunction, and ear pain with normal exam should be treated with minor-care.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['Mild Otitis Externa'],
                                text: 'Soak wick of a cotton ball wick with OTC ear drops. Place in the ear for 24 hours while using the drops. Remove the cotton wick and continue drops for 1 week (3 days after the symptoms have resolved). Keep the ear canal dry. Use OTC ibuprofen as needed for pain. Return to clinic if not resolved in 1 week or worsening symptoms to include pain or fever.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Soak wick of a cotton ball with ear drops. pleace in the ear for 24 hours while using the drops. Remove the cotton wick and continue drops for 1 week (3 days after the symptoms have resolved). Keep the ear canal dry. Return if not improving in 3 days, worsening symptoms, dizziness, loss of hearing, stiff neck',
                                    specLim: [
                                        'Avoidance of situations requiring utilization of ear plugs',
                                        'No swimming'
                                    ],
                                    ancillaryFind: [
                                        {
                                            type: 'med',
                                            modifier: 'hydrocortisone ear drops'
                                        }
                                    ],
                                    medFind: [medList[0], medList[23]],
                                    planInstructions: [
                                        'keep the ear canal dry',
                                        'cotton wick with ear drops for 24 hours, then continue drops for 1 week',
                                        'no swimming / avoid situations requiring ear plugs'
                                    ],
                                    planOrders: { followUp: ['3 days if not improving'] }
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['TMJ'],
                                text: 'another common cause of pain around the ear. Evaluation includes seeing if the pain increases with opening and closing the jaw while placing the finger on the anterior inside of the ear to feel the joint. Ensure pain is not related to the heart. Use OTC ibuprofen for inflammation and pain. Refer to dental if history of teeth grinding. Instruct on avoidance of triggers (excessive chewing, chewing gum). Home therapy is jaw isometric exercises: jaw is open 1 inch and jaw is pushed 1) down against a loosely fisted hand and 2) forward against a hand for 5 seconds each, each set is repeated 5 times per session with 3 sessions per day. Return if not improving within three days.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Refer to dental if history of teeth grinding, ibuprofen as needed for pain, instruct on avoidance of triggers and home jaw exercises. Return if not improving in 3 days, worsening symptoms, dizziness, loss of hearing, stiff neck.',
                                    medFind: [medList[23]],
                                    ancillaryFind: [
                                        {
                                            type: 'refer',
                                            modifier: 'Dental if history of teeth grinding'
                                        }
                                    ],
                                    planInstructions: [
                                        'avoid excessive chewing / chewing gum',
                                        'jaw isometric exercises 3 times daily'
                                    ],
                                    planOrders: { followUp: ['3 days if not improving'] }
                                }
                            },
                            {
                                type: 'lim',
                                ddx: ['Eustachian Tube Dysfunction'],
                                text: 'No scuba diving'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [{ ...Disposition[2], modifier: 'screen cold sx, sore throat if present', screenRefs: [{ id: 'A-3', label: 'Cold Symptoms' }, { id: 'A-1', label: 'Sore Throat' }] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Mild otitis externa, temporal-mandibular joint (TMJ) dysfunction, and ear pain with normal exam should be treated with minor-care.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['Mild Otitis Externa'],
                                text: 'Soak wick of a cotton ball wick with OTC ear drops. Place in the ear for 24 hours while using the drops. Remove the cotton wick and continue drops for 1 week (3 days after the symptoms have resolved). Keep the ear canal dry. Use OTC ibuprofen as needed for pain. Return to clinic if not resolved in 1 week or worsening symptoms to include pain or fever.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Soak wick of a cotton ball with ear drops. pleace in the ear for 24 hours while using the drops. Remove the cotton wick and continue drops for 1 week (3 days after the symptoms have resolved). Keep the ear canal dry. Return if not improving in 3 days, worsening symptoms, dizziness, loss of hearing, stiff neck',
                                    specLim: [
                                        'Avoidance of situations requiring utilization of ear plugs',
                                        'No swimming'
                                    ],
                                    ancillaryFind: [
                                        {
                                            type: 'med',
                                            modifier: 'hydrocortisone ear drops'
                                        }
                                    ],
                                    medFind: [medList[0], medList[23]],
                                    planInstructions: [
                                        'keep the ear canal dry',
                                        'cotton wick with ear drops for 24 hours, then continue drops for 1 week',
                                        'no swimming / avoid situations requiring ear plugs'
                                    ],
                                    planOrders: { followUp: ['3 days if not improving'] }
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['TMJ'],
                                text: 'another common cause of pain around the ear. Evaluation includes seeing if the pain increases with opening and closing the jaw while placing the finger on the anterior inside of the ear to feel the joint. Ensure pain is not related to the heart. Use OTC ibuprofen for inflammation and pain. Refer to dental if history of teeth grinding. Instruct on avoidance of triggers (excessive chewing, chewing gum). Home therapy is jaw isometric exercises: jaw is open 1 inch and jaw is pushed 1) down against a loosely fisted hand and 2) forward against a hand for 5 seconds each, each set is repeated 5 times per session with 3 sessions per day. Return if not improving within three days.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Refer to dental if history of teeth grinding, ibuprofen as needed for pain, instruct on avoidance of triggers and home jaw exercises. Return if not improving in 3 days, worsening symptoms, dizziness, loss of hearing, stiff neck.',
                                    medFind: [medList[23]],
                                    ancillaryFind: [
                                        {
                                            type: 'refer',
                                            modifier: 'Dental if history of teeth grinding'
                                        }
                                    ],
                                    planInstructions: [
                                        'avoid excessive chewing / chewing gum',
                                        'jaw isometric exercises 3 times daily'
                                    ],
                                    planOrders: { followUp: ['3 days if not improving'] }
                                }
                            },
                            {
                                type: 'lim',
                                ddx: ['Eustachian Tube Dysfunction'],
                                text: 'No scuba diving'
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "A-3",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Abnormal Vital Signs" },
                    { text: "Shortness of Breath", noteTag: { target: 'hpi' } },
                    { text: "Stiff Neck", noteTag: { target: 'hpi' } },
                    { text: "Altered Mental Status", noteTag: { target: 'pe', findingKey: 'aoX4', abnormalKey: 'confused' } },
                    { text: "Coughing up blood clots or frank blood", noteTag: { target: 'hpi', label: 'hemoptysis' } }
                ],
                answerOptions: []
            },
            {
                text: "Are red flags present?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            Disposition[0] // CAT I: Provider Now
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['respiratory compromise', 'meningitis', 'sepsis', 'bleeding within lungs'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” Shortness of breath and abnormal pulse oxygenation suggest respiratory compromise. The soldier should be immediately started on oxygen pending further evaluation. Fever with a stiff neck suggests meningitis. Quick Sequential (sepsis-related) Organ Failure Assessment (qSOFA) is comprised of a respiratory rate greater than 21, systolic blood pressure less than 101, and Glasgow coma scale less than 15. Coughing up blood clots or quarter sized amounts of blood can be a sign of bleeding within the lungs.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['sinusitis'],
                                text: 'Soldier with an ongoing productive cough may be contagious and needs to be evaluated for quarters. Viral symptoms that are improving and then get worse or onset of severe pain over the cheekbones/back upper teeth (sinuses) can be a sign of a sinus problem requiring prescription medications.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Productive cough", noteTag: { target: 'hpi' } },
                    { text: "Symptoms > 7 days", noteTag: { target: 'hpi', duration: '> 7 days' } },
                    { text: "Severe sinus or dental pain", noteTag: { target: 'hpi', label: 'severe sinus or dental pain' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[1], modifier: 'place mask', planInstructions: ['given face mask'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['pneumonia', 'sinusitis'],
                                text: 'Soldier with an ongoing productive cough may be contagious and needs to be evaluated for quarters. Viral symptoms that are improving and then get worse or onset of severe pain over the cheekbones/back upper teeth (sinuses) can be a sign of a sinus problem requiring prescription medications.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Symptoms > 7 days", noteTag: { target: 'hpi', duration: '> 7 days' } },
                    { text: "Rebound symptoms", noteTag: { target: 'hpi' } },
                    { text: "Purulent discharge", noteTag: { target: 'pe', findingKey: 'noNasalDischarge', abnormalKey: 'purulentDischarge' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            { ...Disposition[1], modifier: 'place mask', planInstructions: ['given face mask'] }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['retained foreign body', 'infectious process'],
                                text: 'Purulent material is thick, yellow/greenish, foul smelling nasal discharge. Purulent discharge can be a sign of an infection or a retained foreign body in the nose.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['infectious process'],
                                text: 'If symptoms have been going on for over seven days, evaluate for a bacterial infection.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [
                            { ...Disposition[2], screenRefs: [{ id: 'A-1', label: 'Sore Throat' }, { id: 'A-2', label: 'Ear Pain' }] }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['upper respiratory infection'],
                                text: 'Most upper respiratory tract infection symptoms which include sore throat and ear pain are caused by a virus or allergies and do not require antibiotics. Minor-care is focused on improving the symptoms that the Soldier is having while the issue resolves on its own.',
                                assocMcp: {
                                    text: 'Counsel the Soldier to drink plenty of fluids, get plenty of rest, and to cover their mouth when coughing and wash their hands to prevent spread. Stop or limit smoking. Ibuprofen for pain, Acetaminophen for elevated temperature, decongestant for nasal congestion, guaifenesin for mucous, or antihistamine for allergies. Return if it does not improve in 7 days, worsening symptoms, develop sinus pain, lightheaded, neck pain, or fever.',
                                    medFind: [
                                        { ...medList[23] },
                                        { ...medList[0] },
                                        { ...medList[32] },
                                        { ...medList[20] }
                                    ],
                                    specLim: ['Consider quarters/ contagious precautions while febrile'
                                    ],
                                    planInstructions: [
                                        'drink plenty of fluids',
                                        'rest',
                                        'cover mouth when coughing and wash hands',
                                        'stop or limit smoking'
                                    ],
                                    planOrders: { followUp: ['7 days if not improving, or sooner for worsening symptoms, sinus or neck pain, or fever'] }
                                },
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "A-4",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Altered Mental Status", noteTag: { target: 'pe', findingKey: 'aoX4', abnormalKey: 'confused' } },
                    { text: "Focal Neurological Symptom or Sign", noteTag: { target: 'pe', findingKey: 'cnIiXiiGrosslyIntact', abnormalKey: 'cnDeficitSpecify' } },
                    { text: "Dizziness", noteTag: { target: 'hpi' } }
                ],
                answerOptions: []
            },
            {
                text: "Are red flags present?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            Disposition[0]
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” Altered mental status is a sign of a more serious underlying problem. Ear trauma can also result in a concussion that needs to be evaluated further. Focal neurological symptom/sign require further evaluation.'
                            }
                        ],
                        next: null,
                        selectAll: true,
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        disposition: [],
                        next: 2,
                        selectAll: false,
                    }
                ]
            },
            // Q1 - First choice question
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Ringing > 24 hours", noteTag: { target: 'hpi', label: 'tinnitus', duration: '> 24 hours' } },
                    { text: "Ringing without MOI", noteTag: { target: 'hpi', label: 'tinnitus without injury mechanism' } },
                    { text: "Dizziness", noteTag: { target: 'hpi' } },
                    { text: "Visual Trauma", noteTag: { target: 'pe', findingKey: 'pinnaNormalNontender', abnormalKey: 'externalEarTrauma' } },
                    { text: "Decreased hearing", noteTag: { target: 'hpi', label: 'decreased hearing' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            Disposition[0]
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['inner ear pathology'],
                                text: 'Ringing greater than 24 hours or related to an event requires further evaluation. Vertigo or “room-spinning dizziness” can be a symptom of inner ear problems and is often associated with nausea. Distinguish vertigo from light-headedness which is screened separately.'
                            }
                        ],
                        next: null,
                        selectAll: true,
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        disposition: [],
                        next: 3,
                        selectAll: false,
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Loud noise exposure or trauma within 24 hours", noteTag: { target: 'hpi', label: 'loud noise exposure or trauma', duration: 'within 24 hours' } },
                    { text: "Ear drainage", noteTag: { target: 'hpi', label: 'ear drainage' } },
                    { text: "Ear pain", noteTag: { target: 'hpi', label: 'ear pain' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [],
                        next: [4, 5],
                        selectAll: true,
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 6, // Go to Q5
                        selectAll: false,
                    }
                ]
            },
            {
                text: "Perform an otoscope exam (both ears).",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Are any of the following present?",
                type: "choice",
                questionOptions: [
                    { text: 'TM opacification', noteTag: { target: 'pe', findingKey: 'tmIntact', abnormalKey: 'tmOpacification' } },
                    { text: 'immobility', noteTag: { target: 'pe', findingKey: 'tmMobile', abnormalKey: 'tmImmobile' } },
                    { text: 'rupture', noteTag: { target: 'pe', findingKey: 'tmIntact', abnormalKey: 'tmPerforation' } },
                    { text: 'Ear canal foreign body', noteTag: { target: 'pe', findingKey: 'eacClear', abnormalKey: 'eacForeignBody' } },
                    { text: 'wax buildup', noteTag: { target: 'pe', findingKey: 'eacClear', abnormalKey: 'cerumenImpaction' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], modifier: 'Ear irrigation if wax and TM intact', planInstructions: ['ear irrigation performed for cerumen impaction with intact TM'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['TM rupture', 'inner ear pathology', 'foreign body', 'excessive wax'],
                                text: 'Trauma and blast injuries can result in Tympanic Membrane or inner ear problems. Foreign body or excessive wax within the ear canal can result in reversible hearing loss. If excessive wax is present, discuss removal with supervisor.',
                                ancillaryFind: [
                                    { type: 'protocol', modifier: 'Ear irrigation' }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true,
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 6,
                        selectAll: false,
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    {
                        text: "Ear pain",
                        noteTag: { target: 'hpi', label: 'ear pain' },
                    },
                    {
                        text: "Cold symptoms",
                        noteTag: { target: 'hpi', label: 'cold symptoms' },
                    }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[3],
                                text: "Rescreen as Ear Pain, Cold Symptoms",
                                screenRefs: [{ id: 'A-2', label: 'Ear Pain' }, { id: 'A-3', label: 'Cold Symptoms' }]
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the ringing noise is an associated symptom of a cold or flu, it should be screened by the protocol that addresses that primary complaint.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['loud noise exposure'],
                                text: 'Ringing in the ears, if without loss of balance, is not uncommon especially following recent exposure to loud noises from situations such as weapons firing or riding in mechanized vehicles or aircraft. Generally, the ringing in the ears associated with such noises subsides within 24 hours, but may persist in persons who have long histories of exposure.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['tinnitus'],
                                text: 'Further examination is indicated in the absence of exposure to excessive noise or for symptoms lasting longer than 24 hours.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['hearing loss', 'otosclerosis'],
                                text: 'Ringing in the ears, if without loss of balance, can be associated with certain medications such as aspirin, nonsteroidal anti-inflammatory agents, some diuretics, etc. It is also important to check for hearing on the follow-up visit.'
                            }
                        ],
                        next: null,
                        selectAll: true,
                    },
                    {
                        text: "No",
                        disposition: [
                            Disposition[2]
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['loud noise exposure'],
                                text: 'Tinnitus due to recent noise exposure should show improvement over the next 24 hours. Stress the importance of utilizing correct fitting hearing protection. Instruct the Soldier to return for medical assistance if ringing does not improve or if dizziness, ear pain, or hearing loss develops. Temporary sensation of hearing loss can be due to colds or ear infections. Soldiers with upper respiratory infection symptoms should be screened according to those protocols.',
                                assocMcp: {
                                    text: 'Ringing sound after exposure to excessive noise exposure should resolve within 24 hours. Return to clinic if the ringing does not resolve after 24 hours. Return if associated with dizziness (spinning sensation) or worsening symptoms',
                                    medFind: [],
                                    specLim: ['Avoid loud noise exposure x 48 hours'
                                    ],
                                    planInstructions: [
                                        'use properly fitted hearing protection',
                                        'avoid loud noise exposure for 48 hours'
                                    ],
                                    planOrders: { followUp: ['if ringing persists beyond 24 hours, or sooner for dizziness, ear pain, or hearing loss'] }
                                },
                            }
                        ],
                        next: null,
                        selectAll: false,
                    }
                ]
            }
        ]
    },
    {
        id: "A-5",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Airway Compromise", noteTag: { target: 'hpi', label: 'airway compromise' } },
                    { text: "Orthostatic Hypotension", noteTag: { target: 'hpi', label: 'orthostatic hypotension' } },
                    { text: "Bleeding from Gums", noteTag: { target: 'hpi', label: 'gum bleeding' } },
                    { text: "Inability to Move Eye", noteTag: { target: 'hpi', label: 'restricted eye movement' } }
                ],
                answerOptions: []
            },
            {
                text: "Are red flags present?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            Disposition[0]
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['volume depletion'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as Provider Now. Orthostatic hypotension is a sign of volume depletion and can represent a significant amount of blood loss.'
                            }
                        ],
                        next: [2, 3],
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: [2, 3],
                        selectAll: false
                    }
                ]
            },
            {
                text: "Stop the bleeding using the following methods:",
                type: "action",
                questionOptions: [
                    { text: "Tilt head forwards" },
                    { text: "Blow nose gently" },
                    { text: "Give 2 sprays of Oxymetazoline (Afrin)" },
                    { text: "Pinch nose for five minutes with index finger and thumb" }
                ],
                answerOptions: []
            },
            {
                text: "Is the bleeding Controlled?",
                type: "choice",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "No",
                        disposition: [
                            Disposition[0]
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['mucosal trauma', 'posterior nosebleed'],
                                text: 'Nosebleeds normally result from the rupture of small blood vessels inside the nose related to mucosal trauma (nose picking) or irritation (dry climate, blowing nose). 90% occur in the front of septum in the nose and can be controlled by applying external pressure. If the bleeding does not stop, then the nosebleed likely is coming from the back of the nose and needs to be controlled by a privileged provider.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "Yes",
                        disposition: [],
                        next: [4],
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Cut or deformity", noteTag: { target: 'pe', findingKey: 'noExternalDeformities', abnormalKey: 'externalNasalDeformity' } },
                    { text: "Patient is on anticoagulants", noteTag: { target: 'hpi', label: 'anticoagulant use' } },
                    { text: "Patient is using intra-nasal medication", noteTag: { target: 'hpi', label: 'intra-nasal medication use' } },
                    { text: "Patient has high blood pressure ( > 140/80)", noteTag: { target: 'pe', findingKey: 'bpWithinNormalLimits', abnormalKey: 'elevatedBloodPressure' } },
                    { text: "Purulent discharge present", noteTag: { target: 'pe', findingKey: 'noNasalDischarge', abnormalKey: 'purulentDischarge' } },
                    { text: "Recurrent bleed w/o cold", noteTag: { target: 'hpi', label: 'recurrent epistaxis without cold symptoms' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            Disposition[1]
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['nasal trauma'],
                                text: 'Soldiers who have had trauma to the nose with an associated nosebleed require further screening.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['nasal trauma'],
                                text: 'A misaligned broken nose can affect the upper airway and increase the risk of future sinus infections. Other injuries can be associated with the force that caused the trauma and nosebleed.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['coagulopathy'],
                                text: 'Nosebleed while on anticoagulants can make it more difficult to stop a nosebleed and be a sign that the anticoagulation level is too high.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['retained foreign body', 'infection'],
                                text: 'Purulent discharge can be related to a retained foreign body or a concurrent infection that requires additional treatment.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['coagulopathy'],
                                text: 'Recurrent nosebleeds not associated with a cold can be a sign of a bleeding disorder.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        disposition: [],
                        next: [5],
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Current cold or cold symptoms", noteTag: { target: 'hpi', label: 'current cold symptoms' } },
                    { text: "Runny nose", noteTag: { target: 'hpi', label: 'rhinorrhea' } },
                    { text: "Allergy symptoms", noteTag: { target: 'hpi', label: 'allergy symptoms' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[3],
                                text: "Rescreen as Cold symptoms",
                                screenRefs: [{ id: 'A-3', label: 'Cold Symptoms' }]
                            },
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['viral infection', 'nose picking', 'allergies'],
                                text: 'Cold symptoms often result in nosebleeds from recurrent blowing of the nose, rubbing the nose with a tissue after blowing it, picking the nose from congestion, and prominent blood vessels from allergies or inflammation.'
                            },
                            {
                                type: 'dmp',
                                text: 'Soldiers with symptoms of runny nose, congestion, or allergies should be screened with the cold symptoms protocol.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [
                            Disposition[2]
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['nosebleed'],
                                text: 'MCP Nosebleed. Once the bleeding is controlled, tell the Soldier to avoid vigorous blowing of the nose. If the room air is dry a humidifier or vaporizer often helps. Instruct the Soldier to return for medical assistance if the bleeding recurs and is not able to be controlled with tilting the head forward and applying external pressure with the thumb and index finger for 5 minutes or if the amount of blood lost at one time is enough to soak a wash cloth (ask the Soldier to bring in his wash cloth). Saline nasal spray can be used to prevent future nosebleeds if the air is dry after the initial nosebleed has resolved. Decongestant (Oxymetazoline) can be used to constrict the blood vessels.',
                                assocMcp: {
                                    text: 'Do not blow the nose vigorously or wipe the middle of the nose, as it can cause a nosebleed. Medications: nasal saline for prevention if the air is dry, oxymetazoline if recurrent with nasal sx. Humidifier can also be used if the air is dry. Return if unable to get a recurrent nosebleed to stop, notice bleeding from other sites, feeling lightheaded or tired, losing a significant amount of blood, or recurrent without common cold sx.',
                                    medFind: [
                                        { ...medList[32] },
                                    ],
                                    specLim: [],
                                    planInstructions: [
                                        'avoid vigorous nose blowing or wiping the mid-septum',
                                        'nasal saline for prevention if the air is dry',
                                        'use a humidifier if the air is dry',
                                        'if bleeding recurs, tilt head forward and pinch the nose for 5 minutes'
                                    ],
                                    planOrders: { followUp: ['for uncontrolled bleeding, bleeding from other sites, lightheadedness, or significant blood loss'] }
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "B-1",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Fever", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "Saddle Anesthesia", noteTag: { target: 'hpi', label: 'saddle anesthesia' } },
                    { text: "Urinary Retention/Incontinence", noteTag: { target: 'hpi', label: 'urinary retention or incontinence' } },
                    { text: "Fecal Incontinence", noteTag: { target: 'hpi', label: 'fecal incontinence' } },
                    { text: "Motor Deficits", noteTag: { target: 'pe', findingKey: 'normalStrength', abnormalKey: 'decreasedStrength' } },
                    { text: "Trauma with Vertebral Tenderness or Neuropathy", noteTag: [{ target: 'hpi', label: 'traumatic mechanism of injury with neuropathy' }, { target: 'pe', findingKey: 'nonTenderMsk', abnormalKey: 'ttpSpecify' }] },
                    { text: "Dysuria/Frequency", noteTag: { target: 'hpi', label: 'dysuria or urinary frequency' } },
                    { text: "Chest/Abdominal Pain", noteTag: { target: 'hpi', label: 'chest or abdominal pain' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Significant MOI", noteTag: { target: 'hpi', label: 'significant mechanism of injury', lead: true } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.'
                            },
                            {
                                type: 'dmp',
                                text: 'A focused history and physical exam is essential to localizing a Soldier’s complaint of back pain and identifying its source. The HPI should include an OPQRST evaluation of the complaint and the ROS should specifically address red flag symptoms as well as questions related but not limited to infection, trauma, cardiopulmonary, gastrointestinal, and genitourinary, or gynecological complaints.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Are there radicular symptoms below the knee",
                type: "choice",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",

                        disposition: [
                            {
                                ...Disposition[1],
                                text: "AEM Now, PT if available"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['acute back pain', 'nerve impingement'],
                                text: 'Back pain associated with pain, numbness, or tingling running down into the legs may represent central or peripheral nerve impingement and requires further evaluation. Refer to a physical therapist if direct referral is available locally.',
                                ancillaryFind: [
                                    {
                                        type: 'refer',
                                        modifier: 'physical therapy if available'
                                    }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['strain', 'sprain', 'obesity'],
                                text: 'LBP is extremely common in Soldiers. The best treatment is conservative measures including a home exercise program for mobilization and strengthening, ice and heat as needed for inflammation, and pain control with analgesic balm for mild pain, ibuprofen (1st line) and ketorolac (2nd line) for moderate pain. Follow established local protocols for home exercise that focus on stretching the lower back and hamstrings multiple times per day, strengthening the core muscles daily, and pain control as needed. Often obesity is a factor in low back pain and Soldiers should be encouraged to lose weight. Instruct the Soldier to seek medical assistance if pain becomes severe enough to prevent performance of normal duties/activities, worsening of other symptoms, symptoms last longer than one week. If direct access to physical therapy (physical therapy sick call) is available, consider direct referral to physical therapy in accordance with local policy.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Provide home exercise program, activity modification as appropriate. Intermittent ice or heat IAW local protocol for inflammation. Medication: analgesic balm for mild pain, Ibuprofen (1st line) and Ketorolac (2nd line) for moderate pain as needed. Refer to PT if direct access is available. Follow-up: Immediate follow-up for a DP1 or DP2 symptoms. Routine follow-up is recommended for any symptoms that do not improve or worsen',
                                    medFind: [
                                        { ...medList[28] },
                                        { ...medList[23] },
                                        { ...medList[24] }
                                    ],
                                    ancillaryFind: [
                                        {
                                            type: 'refer',
                                            modifier: 'physical therapy if direct access available'
                                        }
                                    ],
                                    specLim: ['No repetitive bending or lifting but may lift/ carry up to 40lbs.', 'Perform stretching, core strengthening home regiment during PT.', 'No ruck marching, running, or jumping but may walk, bike, or swim for cardio'
                                    ],
                                    planInstructions: [
                                        'home exercise program: stretch the lower back and hamstrings several times daily',
                                        'core strengthening daily',
                                        'intermittent ice or heat for inflammation',
                                        'activity modification as tolerated',
                                        'use H2F strength and conditioning support for programming where available'
                                    ],
                                    planOrders: { followUp: ['routine if not improving or worsening'] }
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "B-2",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Bony step off/midline tenderness to palpation", noteTag: { target: 'pe', findingKey: 'noDeformity', abnormalKey: 'stepOffDeformity' } },
                    { text: "Inability to flex neck", noteTag: { target: 'pe', findingKey: 'supple', abnormalKey: 'meningismus' } },
                    { text: "Fever", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "Recent HEENT or dental infection", noteTag: { target: 'hpi', label: 'recent HEENT or dental infection' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Significant MOI", noteTag: { target: 'hpi', label: 'significant mechanism of injury', lead: true } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['vertebral fracture'],
                                text: 'Bony step off and midline tenderness can be signs of a vertebral fracture.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['meningitis', 'vertebral fracture'],
                                text: 'Inability to flex the neck can be a sign of meningitis or fracture. '
                            },
                            {
                                type: 'dmp',
                                ddx: ['infection'],
                                text: 'Recent head, eyes, ears, nose, and throat (HEENT) or dental infection can have progressed to a more serious infection.'
                            },
                            {
                                type: 'dmp',
                                text: 'Action 1. In the setting of trauma, immobilize the head and neck and support ABCs as required, then transfer care to a privileged provider'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Are any of the following present?",
                type: "choice",
                questionOptions: [
                    { text: "Radiating pain", noteTag: { target: 'hpi', label: 'radiating pain' } },
                    { text: "Numbness", noteTag: { target: 'hpi', label: 'numbness' } },
                    { text: "Tingling", noteTag: { target: 'hpi', label: 'tingling' } },
                    { text: "Weakness", noteTag: { target: 'hpi', label: 'weakness' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[1],
                                text: "AEM Now, PT if available"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['nerve impingement'],
                                text: 'Neck pain associated with pain, numbness, or tingling running down into the shoulder or arms may represent central or peripheral nerve impingement and requires further evaluation. Refer to physical therapy if direct referral is available locally.',
                                ancillaryFind: [
                                    {
                                        type: 'refer',
                                        modifier: 'phyisical therapy if available'
                                    }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['sprain', 'strain'],
                                text: 'MCP. Neck pain is extremely common in Soldiers. The best treatment is conservative measures including a home exercise program for mobilization and strengthening, ice and heat as needed for inflammation, and pain as needed. A temporary profile may be required. Instruct the Soldier to work the neck through its range of motion at least twice each day to preserve mobility. This should ideally be done after a 20-minute application of ice. The range of motion exercise should not be vigorous enough to cause pain. Follow established local protocols for home exercise. Medication: analgesic balm for mild pain, ibuprofen (1st line) and ketorolac (2nd line) for moderate pain. Instruct the Soldier to seek medical assistance if pain becomes severe enough to prevent performance of normal duties/activities, worsening of other symptoms, symptoms last longer than one week. If direct access to physical therapy (physical therapy sick call) is available,',
                                assocMcp: {
                                    text: 'Provide home exercise program. Activity modification as appropriate. Intermittent ice or heat as needed for inflammation. Medication: analgesic balm for mild pain, ibuprofen (1st line) and ketorolac (2nd line) for moderate pain as needed. Refer to PT if direct access is available. Follow-up: Immediate follow-up for a DP1 or DP2 symptoms.  Routine follow-up is recommended for any symptoms that do not improve or worsen',
                                    medFind: [
                                        { ...medList[28] },
                                        { ...medList[23] },
                                        { ...medList[24] }
                                    ],
                                    ancillaryFind: [
                                        {
                                            type: 'refer',
                                            modifier: 'physical therapy if available'
                                        }
                                    ],
                                    specLim: ['No rucking or jumping.', 'Consider limiting Kevlar use.', 'Restrict driving if limited ROM.', 'Perform stretching, core strengthening home regiment during PT'
                                    ]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "B-3",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Distal Pulses Abnormal", noteTag: { target: 'pe', findingKey: 'pulses2PlusEqual', abnormalKey: 'diminishedPulsesExt' } },
                    { text: "Distal Sensation Abnormal", noteTag: { target: 'pe', findingKey: 'intactToLightTouchExt', abnormalKey: 'decreasedSensationExt' } },
                    { text: "Deformity", noteTag: { target: 'pe', findingKey: 'noDeformity', abnormalKey: 'deformity' } },
                    { text: "Cardiac Symptoms", noteTag: { target: 'hpi', label: 'cardiac symptoms' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "The shoulder is red/warm", noteTag: { target: 'pe', findingKey: 'noWarmth', abnormalKey: 'warmth' } },
                    { text: "Abdominal symptoms", noteTag: { target: 'hpi', label: 'abdominal symptoms' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], modifier: 'Immobilize the injured extremity before transport or referral', planInstructions: ['injured extremity immobilized prior to transport'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['dislocation', 'fracture', 'myocardial infarction'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” Abnormal distal pulse or sensation in the setting of trauma is a medical emergency require immediate evaluation. Deformity can be a dislocated shoulder or fracture. Myocardial infarction can be associated with shoulder pain.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['myocardial infarction', 'infection', 'extrinsic cause'],
                                text: 'The red flags indicate a medical emergency. Immobilize the affected extremity prior to transport if associated with trauma. Immediately refer shoulder pain associated with cardiac symptoms (sweating, shortness of breath, chest or jaw pain/ pressure). A red, warm, swollen joint or pain with fever can be a sign of an infected joint requiring immediate surgical evaluation. Abdominal symptoms suggest an extrinsic cause requiring evaluation.'
                            },
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Symptoms > 3 weeks", noteTag: { target: 'hpi', label: 'symptoms > 3 weeks' } },
                    { text: "Neurologic symptoms", noteTag: { target: 'hpi', label: 'neurologic symptoms' } },
                    { text: "Limited motion", noteTag: { target: 'pe', findingKey: 'normalRom', abnormalKey: 'limitedRom' } },
                    { text: "Laceration", noteTag: { target: 'pe', findingKey: 'noLesions', abnormalKey: 'woundSpecify' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[1],
                                text: "AEM Now, PT if available",
                                modifier: 'Sling the injured extremity for comfort before transport or referral',
                                planInstructions: ['injured extremity placed in a sling for comfort prior to transport']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['nerve impingement', 'fracture'],
                                text: 'Neurologic symptoms (numbness, weakness) suggest nerve impingement. Limited motion suggests a more significant injury that should be placed in a sling and require further evaluation. Laceration may require closure.',
                                ancillaryFind: [
                                    {
                                        type: 'refer',
                                        modifier: 'physical therapy if available'
                                    }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['sprain', 'strain'],
                                text: 'The best treatment is conservative measures including a home exercise program for mobilization and strengthening and analgesics as needed. A temporary profile may be required. Instruct the Soldier to work the injured shoulder through its range of motion (but not vigorous enough to cause pain) at least twice each day to preserve mobility after a 20-minute application of ice. Follow established local protocols for home exercise. Medication: analgesic balm for mild pain, ibuprofen (1st line) and ketorolac (2nd line) for moderate pain. Instruct the Soldier to seek medical assistance if pain becomes severe enough to prevent performance of normal duties/activities, worsening of other symptoms, symptoms last longer than one week.", "Refer to PT if direct access to physical therapy (physical therapy sick call) is available, in accordance with local policy.',
                                assocMcp: {
                                    text: 'Provide home exercise program. Activity modification as appropriate", "Intermittent ice or heat for inflammation", "Medication: analgesic balm for mild pain, ibuprofen (1st line) and ketorolac (2nd line) for moderate pain as needed", "Refer to PT if direct access is available", "Follow-up: Immediate follow-up for a DP1 or DP2 symptoms. Routine follow-up is recommended for any symptoms that do not improve or worsen.',
                                    medFind: [
                                        { ...medList[28] },
                                        { ...medList[23] },
                                        { ...medList[24] }
                                    ],
                                    ancillaryFind: [
                                        {
                                            type: 'refer',
                                            modifier: 'physical therapy if available'
                                        }
                                    ],
                                    specLim: ['May lift, push, pull up to 5 lbs.', 'No overhead lifting or repetitive activities.', 'Perform stretching, core strengthening home regiment during PT'
                                    ]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "B-4",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Distal Pulses Abnormal", noteTag: { target: 'pe', findingKey: 'pulses2PlusEqual', abnormalKey: 'diminishedPulsesExt' } },
                    { text: "Distal Sensation Abnormal", noteTag: { target: 'pe', findingKey: 'intactToLightTouchExt', abnormalKey: 'decreasedSensationExt' } },
                    { text: "Deformity", noteTag: { target: 'pe', findingKey: 'noDeformity', abnormalKey: 'deformity' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "The elbow is red/warm", noteTag: { target: 'pe', findingKey: 'noWarmth', abnormalKey: 'warmth' } },
                    { text: "Diffuse Pain", noteTag: { target: 'hpi', label: 'diffuse pain' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” Abnormal distal pulse or sensation in the setting of trauma is a medical emergency requiring immediate evaluation.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['fracture', 'dislocation', 'infection', 'systemic cause'],
                                text: 'Immobilize the affected extremity prior to transport if associated with trauma. A red, warm, swollen joint or pain with fever can be a sign of an infected joint requiring immediate surgical evaluation. Diffuse pain that involves multiple joints or muscles may represent a systemic cause and requires further evaluation.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Limited ROM", noteTag: { target: 'pe', findingKey: 'normalRom', abnormalKey: 'limitedRom' } },
                    { text: "Neck, Shoulder Sx", noteTag: { target: 'hpi', label: 'neck or shoulder symptoms' } },
                    { text: "Sx > 2 weeks", noteTag: { target: 'hpi', label: 'symptoms > 2 weeks' } },
                    { text: "Ulnar Hand Sx", noteTag: { target: 'hpi', label: 'ulnar-sided hand symptoms' } },
                    { text: "Swelling", noteTag: { target: 'pe', findingKey: 'noSwelling', abnormalKey: 'swelling' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[1],
                                text: "AEM Now, PT if available"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['joint pathology', 'nerve impingement'],
                                text: 'Limited ROM and swelling may represent an issue within the joint requiring further evaluation. Neck and shoulder issues may refer pain to the elbow. Ulnar nerve pain may be referred to the ulnar side of the forearm, hand, pinky, and ring finger area.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['sprain', 'strain'],
                                text: 'The best treatment is conservative measures including a home exercise program for mobilization and strengthening and analgesics as needed. A temporary profile may be required. Instruct the Soldier to work the injured elbow through its range of motion at least twice each day to preserve mobility. This should ideally be done after a 20-minute application of ice. The range of motion exercise should not be vigorous enough to cause pain. Follow established local protocols for home exercise. Medication: analgesic balm for mild pain, ibuprofen (1st line) and ketorolac (2nd line) for moderate pain. Instruct the Soldier to seek medical assistance if pain becomes severe enough to prevent performance of normal duties/activities, worsening of other symptoms, symptoms last longer than one week. If direct access to physical therapy (physical therapy sick call) is available, consider direct referral to physical therapy in accordance with local policy.',
                                assocMcp: {
                                    text: 'Provide home exercise program. Activity modification as appropriate. Intermittent ice or heat for inflammation. Medication: analgesic balm for mild pain, ibuprofen (1st line) and ketorolac (2nd line) for moderate pain as needed. Refer to PT if direct access is available. Follow-up: Immediate follow-up for a DP1 or DP2 symptoms. Routine follow-up is recommended for any symptoms that do not improve or worsen.',
                                    medFind: [
                                        { ...medList[28] },
                                        { ...medList[23] },
                                        { ...medList[24] }
                                    ],
                                    ancillaryFind: [
                                        {
                                            type: 'refer',
                                            modifier: 'phyisical therapy if available'
                                        }
                                    ],
                                    specLim: ['May lift, push, pull up to 5 lbs.', 'No repetitive bending of elbow or turning/ bending of wrist.', 'Perform stretching, core strengthening home regiment during PT'
                                    ],
                                }
                            }
                        ],
                        disposition: [Disposition[2]],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    // Search Tag B-5
    {
        id: "B-5",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Distal Pulses Abnormal", noteTag: { target: 'pe', findingKey: 'pulses2PlusEqual', abnormalKey: 'diminishedPulsesExt' } },
                    { text: "Distal Sensation Abnormal", noteTag: { target: 'pe', findingKey: 'intactToLightTouchExt', abnormalKey: 'decreasedSensationExt' } },
                    { text: "Deformity", noteTag: { target: 'pe', findingKey: 'noDeformity', abnormalKey: 'deformity' } },
                    { text: "Open Fracture", noteTag: [{ target: 'pe', findingKey: 'noDeformity', abnormalKey: 'deformity' }, { target: 'pe', findingKey: 'noLesions', abnormalKey: 'woundSpecify' }] }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags Present" },
                    { text: "Red/warm", noteTag: { target: 'pe', findingKey: 'noWarmth', abnormalKey: 'warmth' } },
                    { text: "Trauma/ FOOSH", noteTag: { target: 'hpi', label: 'trauma (FOOSH mechanism)' } },
                    { text: "No MOI", noteTag: { target: 'hpi', label: 'no mechanism of injury' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: 'immobilize the injured extremity before transport or referral',
                                planInstructions: ['injured extremity immobilized prior to transport']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” Abnormal distal pulse or sensation in the setting of trauma is a medical emergency requiring immediate evaluation.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['fracture', 'dislocation', 'septic joint', 'rheumatoid arthritis', 'lyme disease'],
                                text: 'In the setting of trauma, the red flags are an indicator of a medical emergency. Immobilize the affected extremity prior to transport. A red, warm, swollen joint or pain with fever can be a sign of an infected joint requiring immediate surgical evaluation. Trauma and pain without recent trauma or overuse injury may represent a systemic problem to include rheumatoid arthritis or Lyme disease.',
                                ancillaryFind: [
                                    { type: 'protocol', modifier: 'immobilize affected extremity prior to transport' }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Index, thumb sx", noteTag: { target: 'hpi', label: 'index finger or thumb symptoms' } },
                    { text: "Clicking/popping", noteTag: { target: 'hpi', label: 'clicking or popping' } },
                    { text: "Mobile mass over tendon", noteTag: { target: 'hpi', label: 'mobile mass over a tendon' } },
                    { text: "Laceration", noteTag: { target: 'pe', findingKey: 'noLesions', abnormalKey: 'woundSpecify' } },
                    { text: "Inability to do job", noteTag: { target: 'hpi', label: 'inability to perform job duties' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[1],
                                text: "AEM Now, PT/OT if available"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['carpal tunnel syndrome', 'tendon instability', 'ganglion'],
                                text: 'Index finger or thumb numbness, pain, or weakness are symptoms of carpal tunnel syndrome. Clicking or popping with pain can be a sign of tendon instability. Ganglion is a mobile mass over a tendon that can be referred for drainage and treatment.',
                                ancillaryFind: [{ type: 'refer', modifier: 'PT/OT if available' }]
                            },
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['sprain', 'overuse', 'strain'],
                                text: 'the best treatment is conservative measures including a home exercise program for mobilization and strengthening and analgesics as needed. Instruct the Soldier to work the injured wrist through its range of motion (but not vigorous enough to cause pain) at least twice each day to preserve mobility after a 20-minute application of ice. Follow established local protocols for home exercise. Medication: analgesic balm for mild pain, ibuprofen (1st line) and ketorolac (2nd line) for moderate pain. Instruct the Soldier to seek medical assistance if pain becomes severe enough to prevent performance of normal duties/activities, worsening of other symptoms, symptoms last longer than one week. If direct access to physical therapy (physical therapy sick call) / occupational therapy is available, consider direct referral to physical therapy / occupational therapy in accordance with local policy.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'provide home exercise program, activity modification as appropriate. Intermittent ice or heat for inflammation. medication: analgesic balm for mild pain, ibuprofen (1st line) and ketorolac (2nd line) for moderate pain as needed. Refer to PT/OT if direct access is available. Follow-up immediate follow-up for DP1 or DP2 symptoms. Routine follow-up is recommended for any symptoms that do not improve or worsen.',
                                    medFind: [medList[23], medList[24], medList[28]],
                                    ancillaryFind: [{ type: 'refer', modifier: 'PT/OT if direct access available' }],
                                    specLim: ['may lift, push, pull up to 5 lbs.', 'may wrap or wear a brace for comfort', 'no repetitive bending of wrist', 'perform stretching, core strengthening, home regiment during PT/OT']
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    // Search Tag B-6
    {
        id: "B-6",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Abnormal Capillary Refill", noteTag: { target: 'pe', findingKey: 'capRefillLt3SecExt', abnormalKey: 'delayedCapRefillExt' } },
                    { text: "Abnormal Distal Sensation", noteTag: { target: 'pe', findingKey: 'intactToLightTouchExt', abnormalKey: 'decreasedSensationExt' } },
                    { text: "Palmar Infection", noteTag: { target: 'hpi', label: 'palmar infection' } },
                    { text: "Deformity", noteTag: { target: 'pe', findingKey: 'noDeformity', abnormalKey: 'deformity' } },
                    { text: "Significant Burn", noteTag: { target: 'pe', findingKey: 'skinIntact', abnormalKey: 'burn' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Crush Injury", noteTag: { target: 'hpi', label: 'crush injury' } },
                    { text: "History of Punching", noteTag: { target: 'hpi', label: 'history of punching injury' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” Abnormal distal pulse or sensation in the setting of trauma is a medical emergency requiring immediate evaluation. Significant burns of the hands are considered high risk and should be evaluated for referral to a burn center.'
                            },
                            {
                                type: 'dmp',
                                text: 'The red flags are an indication of a medical emergency. In the setting of trauma, immobilize the affected extremity prior to transport. Crush injuries and history of punching something are common causes of fractures requiring further evaluation.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Finger catching/locking", noteTag: { target: 'hpi', label: 'finger catching or locking' } },
                    { text: "Laceration", noteTag: { target: 'pe', findingKey: 'noLesions', abnormalKey: 'woundSpecify' } },
                    { text: "Ulcers", noteTag: { target: 'pe', findingKey: 'noLesions', abnormalKey: 'lesionSpecify' } },
                    { text: "Abscess", noteTag: { target: 'pe', findingKey: 'noLesions', abnormalKey: 'abscessDerm' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[1],
                                text: "AEM Now, PT if appropriate"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['trigger finger', 'herptic whitlow', 'laceration', 'abscess'],
                                text: 'Finger catching or locking during flexion may represent trigger finger. Ulcers can represent herpetic whitlow (herpes infection). Lacerations and abscesses require further evaluation.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['Paronychia'],
                                text: 'Instruct the Soldier to soak the finger in warm water for 10-15 minutes three times per day and apply topical antibiotic cream after each soak. Ibuprofen (1st line) or acetaminophen (2nd line) can be provided as needed for pain. Ketorolac (3rd line) can be used once on presentation if needed for moderate pain. Return if worsening, increasing redness, abscess formation, not improving in two days. ',
                                assocMcp: {
                                    text: '10-15min warm soaks 3 times per day and topical antibiotic cream after each soak. Ibuprofen (1st line) or acetaminophen (2nd line) as needed for pain. Ketorolac (3rd line) can be used once on presentation for moderate pain. Return if worsening, spreading redness, abscess formation, not improving in 2 days.',
                                    medFind: [
                                        { ...medList[23] },
                                        { ...medList[0] },
                                        { ...medList[24] }
                                    ],
                                    specLim: ['Keep area clean and dry']
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['Sprain'],
                                text: 'Anatomically splint the finger to the adjacent finger with tape. Instruct the Soldier on activity modification as appropriate. Instruct the Soldier on the intermittent use of ice for swelling, ibuprofen (1st line) or acetaminophen (2nd line) as needed for pain. Ketorolac (3rd line) can be used once on presentation if needed for moderate pain. Return to clinic if the symptoms are getting worse, pain becomes severe enough to prevent performance of normal duties/activities, or improvement is not seen within one week.',
                                assocMcp: {
                                    text: 'Activity modification as appropriate, Intermittent ice for swelling, ibuprofen (1st line) or acetaminophen (2nd line) as needed for pain. Splint to adjacent finger. Return if worsening or not improving.',
                                    medFind: [
                                        { ...medList[23] },
                                        { ...medList[0] },
                                        { ...medList[24] }
                                    ],
                                    specLim: ['May Lift, push, pull up to 5 lbs.', 'May tape or brace comfort.', 'No contact sports']
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "B-7",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Abnormal PMS", noteTag: [{ target: 'pe', findingKey: 'pulses2PlusEqual', abnormalKey: 'diminishedPulsesExt' }, { target: 'pe', findingKey: 'normalStrength', abnormalKey: 'decreasedStrength' }, { target: 'pe', findingKey: 'intactToLightTouchExt', abnormalKey: 'decreasedSensationExt' }] },
                    { text: "Deformity", noteTag: { target: 'pe', findingKey: 'noDeformity', abnormalKey: 'deformity' } },
                    { text: "High Energy Trauma", noteTag: { target: 'hpi', label: 'high-energy trauma' } },
                    { text: "Suspect Stress Fracture (increased with weight bearing or during exercise, endurance training, change in exercise routine)", noteTag: { target: 'hpi', label: 'suspected stress fracture' } },
                    { text: "Severe Pain", noteTag: { target: 'hpi', label: 'severe pain' } }
                ],
                answerOptions: []
            },
            {
                text: "Red Flags present?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                text: "Provider Now, BSI Policy",
                                modifier: "mmobilize the hip or femur as indicated if associated with trauma. Stress injury: crutches (toe touch)",
                                planInstructions: ['hip/femur immobilized as indicated for trauma', 'crutches issued with toe-touch weight bearing for suspected stress injury']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” Abnormal distal pulse or sensation in the setting of trauma is a medical emergency requiring immediate evaluation.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['hip fracture', 'stress injury'],
                                text: 'Significant force of trauma to include car accident can cause a hip fracture. Immobilize the affected extremity prior to transport. Pain with weight bearing or starts after a certain point during exercise can be a sign of a stress injury. Increase in exercise, long endurance training, or recent modification to training can be risk factors of a stress injury. Place the Soldier on crutches with toe touch weight bearing until a bone stress injury is ruled out.',
                                ancillaryFind: [
                                    {
                                        type: 'protocol',
                                        modifier: 'crutches, toe touch weight bearing'
                                    }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Paresthesia", noteTag: { target: 'hpi', label: 'paresthesia' } },
                    { text: "Not worse with direct pressure, hip flexion", noteTag: { target: 'hpi', label: 'pain not worse with direct pressure or hip flexion' } },
                    { text: "Limited ROM", noteTag: { target: 'pe', findingKey: 'normalRom', abnormalKey: 'limitedRom' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[1],
                                text: "AEM Now, PT if available"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['nerve entrapment', 'abdominal pathology', 'testicular pathology', 'inguinal hernia'],
                                text: 'Lateral hip pain with paresthesia is the classic presentation for lateral femoral cutaneous nerve entrapment. Abdominal pathology, testicular pathology, inguinal hernia may present with anterior hip pain that is not worse with palpation, flexion, or weight bearing.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['strain', 'sprain'],
                                text: 'The best treatment is conservative measures including a home exercise program for mobilization and strengthening and analgesics as needed. Instruct the Soldier to work the injured wrist through its range of motion (but not vigorous enough to cause pain) at least twice each day to preserve mobility after a 20-minute application of ice. Follow established local protocols for home exercise. Medication: analgesic balm for mild pain, ibuprofen (1st line) and ketorolac (2nd line) for moderate pain. Instruct the Soldier to seek medical assistance if pain becomes severe enough to prevent performance of normal duties/activities, pain with weight bearing or exercise develops, worsening of symptoms, symptoms last longer than 3 days. If direct access to physical therapy (physical therapy sick call) is available, consider direct referral to physical therapy in accordance with local policy.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Provide home exercise program. Activity modification as appropriate. Intermittent ice or heat for inflammation. Medication: analgesic balm for mild pain, ibuprofen (1st line) and ketorolac (2nd line) for moderate pain as needed. Refer to PT if direct access is available',
                                    medFind: [],
                                    ancillaryFind: [
                                        {
                                            type: 'refer',
                                            modifier: 'physical therapy sick call if available'
                                        }
                                    ],
                                    specLim: ['No running, jumping but may walk up to ¼ mile at own pace/ distance and stand up to 20min', 'May Lift, carry, push, pull up to 25 lbs', 'No repetitive lifting from floor', 'Perform stretching, core strengthening home regiment during PT']
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "B-8",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Abnormal PMS", noteTag: [{ target: 'pe', findingKey: 'pulses2PlusEqual', abnormalKey: 'diminishedPulsesExt' }, { target: 'pe', findingKey: 'normalStrength', abnormalKey: 'decreasedStrength' }, { target: 'pe', findingKey: 'intactToLightTouchExt', abnormalKey: 'decreasedSensationExt' }] },
                    { text: "Deformity", noteTag: { target: 'pe', findingKey: 'noDeformity', abnormalKey: 'deformity' } },
                    { text: "High Energy Trauma", noteTag: { target: 'hpi', label: 'high-energy trauma' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags present" },
                    { text: "Red/ warm", noteTag: { target: 'pe', findingKey: 'noWarmth', abnormalKey: 'warmth' } },
                    { text: "Immediate swelling after trauma", noteTag: { target: 'hpi', label: 'immediate swelling after trauma' } },
                    { text: "No MOI", noteTag: { target: 'hpi', label: 'no mechanism of injury' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: "Immobilize the injured extremity before transport",
                                planInstructions: ['injured extremity immobilized prior to transport']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.”'
                            },
                            {
                                type: 'dmp',
                                ddx: ['fracture', 'infection', 'hemarthrosis', 'inflammatory condition'],
                                text: 'In the setting of trauma, deformity with loss of peripheral pulses or sensation is an indication of a medical emergency. High energy trauma to include car accident, skiing injury, or fall from a height should be assumed to have a serious injury until ruled out. Immobilize the affected extremity prior to transport. Red, warm joint could represent inflammation or infection. Swelling immediately after a traumatic event can be a sign of bleeding into the knee joint. Closer the pain and swelling are related to the traumatic event, the more likely there is a significant injury. Lack of an identifiable cause or relation to activity suggests an inflammatory cause that requires further evaluation.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Swelling", noteTag: { target: 'pe', findingKey: 'noSwelling', abnormalKey: 'swelling' } },
                    { text: "Decreased ROM", noteTag: { target: 'pe', findingKey: 'normalRom', abnormalKey: 'limitedRom' } },
                    { text: "Previous knee injury", noteTag: { target: 'hpi', label: 'previous knee injury' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        disposition: [
                            {
                                ...Disposition[1],
                                text: "AEM Now, PT if available"
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        disposition: [Disposition[2]],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "B-9",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Abnormal Distal Pulse", noteTag: { target: 'pe', findingKey: 'pulses2PlusEqual', abnormalKey: 'diminishedPulsesExt' } },
                    { text: "Abnormal Sensation", noteTag: { target: 'pe', findingKey: 'intactToLightTouchExt', abnormalKey: 'decreasedSensationExt' } },
                    { text: "Deformity", noteTag: { target: 'pe', findingKey: 'noDeformity', abnormalKey: 'deformity' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags present" },
                    { text: "Calf squeeze", noteTag: { target: 'pe', findingKey: 'thompson', abnormalKey: 'thompsonPos' } },
                    { text: "Unrelated to overuse or injury", noteTag: { target: 'hpi', label: 'symptoms unrelated to overuse or injury' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], modifier: 'immobilize the injured extremity before transport', planInstructions: ['injured extremity immobilized prior to transport'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.”'
                            },
                            {
                                type: 'dmp',
                                ddx: ['fracture', 'dislocation', 'achilles tendon rupture'],
                                text: 'In the setting of trauma, deformity with loss of peripheral pulses or sensation is an indication of a medical emergency. Immobilize the affected extremity prior to transport. If posterior ankle pain, have the Soldier lie on his or her stomach and squeeze the calf. The test is positive if the foot does not plantar flex with squeezing the calf indicative of a possible Achilles tendon rupture. Pain unrelated to overuse or injury could be an inflammatory process requiring further evaluation.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Ottowa test", noteTag: { target: 'hpi', label: 'positive Ottawa ankle rule' } },
                    { text: "Squeeze Test", noteTag: { target: 'pe', findingKey: 'squeezeTest', abnormalKey: 'squeezeTestPos' } },
                    { text: "Medial injury", noteTag: { target: 'hpi', label: 'medial ankle injury' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['fracture', 'contusion'],
                                text: 'Ottawa rules are a way of screening for the likelihood of a fracture associated with an ankle sprain. Inability to bear weight after and take four steps, tenderness over the posterior tip of the medial or lateral malleolus, or tenderness at the proximal metatarsal are signs of a potential fracture. Squeeze test evaluates for syndesmotic sprain by compressing the fibula against the tibia at the mid-calf.',
                                ancillaryFind: [
                                    { type: 'protocol', modifier: 'Ottawa ankle rules' },
                                    { type: 'rad', modifier: 'x-ray' },
                                ]
                            }
                        ],
                        disposition: [
                            {
                                ...Disposition[1],
                                text: "AEM Now, PT if available",
                                modifier: "x-ray, crutches, and PT education",
                                planInstructions: ['crutches issued', 'physical therapy home exercise education provided']
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['strain', 'sprain', 'contusion'],
                                text: 'the best treatment is conservative measures including a home exercise program for mobilization and strengthening and analgesics as needed. Instruct the Soldier to work the injured ankle through its range of motion at least three times each day to increase mobility. This should ideally be done after a 20-minute application of ice. The range of motion exercise should not be vigorous enough to cause pain. Follow established local protocols for home exercise. Medication: analgesic balm for mild pain, ibuprofen (1st line) and ketorolac (2nd line) for moderate pain. Instruct the Soldier to seek medical assistance if pain becomes severe enough as to prevent performance of normal duties/activities, worsening, not improving within one week. If direct access to physical therapy (Physical Therapy sick call) is available, consider direct referral to physical therapy in accordance with local policy.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'provide home exercise program and wrap the ankle and activity modification as appropriate. intermittent ice or heat for inflammation. elevate for swelling. medication: analgesic balm for mild pain, ibuprofen (1st line) and ketorolac (2nd line) for moderate pain as needed. Refer to PT if direct access is available. Follow-up: immediate follow-up for DP1 or DP2 symptoms. Return to clinic if worsening or not improving within 1 week.',
                                    medFind: [medList[28], medList[23], medList[24]],
                                    ancillaryFind: [{ type: 'refer', modifier: 'PT if direct access available' }],
                                    specLim: ['no running, jumping, rucking but may walk up to 1/4 mile at own pace/distance and stand up to 20min', 'may lift, carry up to 25 lbs.', 'limit walking over uneven terrain', 'perform stretching, strengthening home regiment during PT', 'may wear brace or wrap']
                                }
                            }
                        ],
                        disposition: [Disposition[2]],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "B-10",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Abnormal Distal Pulse", noteTag: { target: 'pe', findingKey: 'pulses2PlusEqual', abnormalKey: 'diminishedPulsesExt' } },
                    { text: "Abnormal Sensation", noteTag: { target: 'pe', findingKey: 'intactToLightTouchExt', abnormalKey: 'decreasedSensationExt' } },
                    { text: "Deformity", noteTag: { target: 'pe', findingKey: 'noDeformity', abnormalKey: 'deformity' } },
                    { text: "Suspect Stress Fracture (increased with weight bearing or during exercise, endurance training, change in exercise routine)", noteTag: { target: 'hpi', label: 'suspected stress fracture' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags present" },
                    { text: "Constant pain", noteTag: { target: 'hpi', label: 'constant pain' } },
                    { text: "Unrelated to overuse or injury", noteTag: { target: 'hpi', label: 'symptoms unrelated to overuse or injury' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                text: "Provider Now. Bone Stress Injury (BSI) policy",
                                modifier: "immobilize the injured extremity before transport",
                                planInstructions: ['injured extremity immobilized prior to transport']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.”'
                            },
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'In the setting of trauma, deformity with loss of peripheral pulses or sensation is an indication of a medical emergency. Immobilize the affected extremity prior to transport. Constant pain can be a sign of a more serious injury. Unrelated to overuse or injury can be a sign of inflammation requiring further evaluation.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Numbness", noteTag: { target: 'hpi', label: 'numbness' } },
                    { text: "Red and warm", noteTag: { target: 'pe', findingKey: 'noWarmth', abnormalKey: 'warmth' } },
                    { text: "Abscess", noteTag: { target: 'pe', findingKey: 'noLesions', abnormalKey: 'abscessDerm' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[1],
                                text: "AEM Now, PT if appropriate"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "B-11",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Abnormal Distal Pulse", noteTag: { target: 'pe', findingKey: 'pulses2PlusEqual', abnormalKey: 'diminishedPulsesExt' } },
                    { text: "Abnormal Sensation", noteTag: { target: 'pe', findingKey: 'intactToLightTouchExt', abnormalKey: 'decreasedSensationExt' } },
                    { text: "Deformity", noteTag: { target: 'pe', findingKey: 'noDeformity', abnormalKey: 'deformity' } },
                    { text: "Cola Colored Urine", noteTag: { target: 'hpi', label: 'cola-colored urine' } },
                    { text: "Inability to Urinate", noteTag: { target: 'hpi', label: 'inability to urinate' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags present" },
                    { text: "Severe pain", noteTag: { target: 'hpi', label: 'severe pain' } },
                    { text: "Suspect stress fracture", noteTag: { target: 'hpi', label: 'suspected stress fracture' } },
                    { text: "Swelling, erythema", noteTag: [{ target: 'pe', findingKey: 'noSwelling', abnormalKey: 'swelling' }, { target: 'pe', findingKey: 'noRashes', abnormalKey: 'erythema' }] }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['ischemic limb','fx','rhabdomyolysis','compartment syndrome','stress injury'],
                                text: 'In the setting of trauma, deformity with loss of peripheral pulses or sensation is an indication of a medical emergency. Immobilize the affected extremity prior to transport. Cola colored urine or inability to urinate after exercise can be a sign of rhabdomyolysis. Bolus 1 liter of normal saline to help flush the myoglobin out of the kidneys. Severe pain can be a sign of compartment syndrome and may require emergent surgical decompression. Pain with weight bearing or starts after a certain point during exercise can be a sign of a stress injury. Increase in exercise, long endurance training, or recent modification to training can be risk factors of a stress injury. Place the Soldier on crutches until a bone stress injury is ruled out. Swelling or erythema can be signs of an infection or a venous blood clot'
                            }
                        ],
                        disposition: [
                            {
                                ...Disposition[0],
                                text: "Provider Now",
                                modifier: "BSI Policy",
                                planInstructions: ['managed under the bone stress injury (BSI) policy']
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Abnormal joint function, limited range of motion or loss of strength", noteTag: [{ target: 'pe', findingKey: 'normalRom', abnormalKey: 'limitedRom' }, { target: 'pe', findingKey: 'normalStrength', abnormalKey: 'decreasedStrength' }] },
                    { text: "Laceration", noteTag: { target: 'pe', findingKey: 'noLesions', abnormalKey: 'woundSpecify' } },
                    { text: "Pain > 1 week", noteTag: { target: 'hpi', label: 'pain > 1 week' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['strain','laceration'],
                                text: ' Limited motion or loss of strength can be a sign of a muscle tear or rupture. Laceration needs to be evaluated for possible closure'
                            }
                        ],
                        disposition: [
                            {
                                ...Disposition[1],
                                text: "AEM Now, PT if available",
                                modifier: "Provide crutch if needed"
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'MCP for overuse injuries: exercise modification should be done to limit the use of the area that is involved. Instruct the Soldier to stretch the injured area for at least a minute four times per day. Home exercise program can be used to strengthen the area. Follow established local protocols for home exercise. Intermittent ice and heat can be used for inflammation. Medication: analgesic balm for mild pain, ibuprofen (1st line) and ketorolac (2nd line) for moderate pain. Instruct the Soldier to seek medical assistance if pain becomes so severe as to prevent performance of normal duties/activities, worsening, development of significant swelling or skin color change, soreness in uninjured areas, or not improving within one week. If direct access to physical therapy (physical therapy sick call) is available, consider direct referral to physical therapy in accordance with local policy.'
                            }
                        ],
                        disposition: [Disposition[2]],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "C-1",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Vomiting Blood or Coffee Grinds, Melena", noteTag: { target: 'hpi', label: 'hematemesis, coffee-ground emesis, or melena' } },
                    { text: "Neurologic Symptoms", noteTag: { target: 'hpi', label: 'neurologic symptoms' } },
                    { text: "Chest Pain", noteTag: { target: 'hpi', label: 'chest pain' } },
                    { text: "Abdominal Pain followed by Nausea", noteTag: { target: 'hpi', label: 'abdominal pain followed by nausea' } },
                    { text: "Abdominal Distension", noteTag: { target: 'pe', findingKey: 'nonDistended', abnormalKey: 'distended' } }
                ],
                answerOptions: []
            },
            {
                text: "Red Flags?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['intestinal bleed', 'increased intracranial pressure', 'myocardial infarction'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” Vomiting blood/coffee grinds and melena can be signs of an intestinal bleed. Neurologic symptoms can be a sign of increased intracranial pressure. Myocardial infarction can present with nausea.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Chemotherapy", noteTag: { target: 'hpi', label: 'chemotherapy' } },
                    { text: "BMI < 18", noteTag: { target: 'hpi', label: 'BMI < 18' } },
                    { text: "Diabetes", noteTag: { target: 'hpi', label: 'diabetes' } },
                    { text: "Recent head trauma w/in 72 hrs", noteTag: { target: 'hpi', label: 'recent head trauma within 72 hours' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['diabetes', 'bulimia', 'gastroparesis'],
                                text: 'These represent the possibility of more significant underlying medical conditions. A common side effect of chemotherapy treatment is nausea and vomiting that is sometimes difficult to control. BMI less than 18 can be a sign of an eating disorder like bulimia or another significant medical condition. Uncontrolled diabetes and gastroparesis due to diabetes can also present with nausea and vomiting.'
                            }
                        ],
                        disposition: [Disposition[0]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Greater than 72 hrs", noteTag: { target: 'hpi', label: 'symptoms > 72 hours' } },
                    { text: "Signs of fluid depletion, orthostatic hypotension", noteTag: [{ target: 'pe', findingKey: 'mucosaMoistAndClear', abnormalKey: 'dryMucousMembranes' }, { target: 'hpi', label: 'orthostatic hypotension' }] },
                    { text: "Unable to maintain oral intake", noteTag: { target: 'hpi', label: 'unable to maintain oral intake' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[1],
                                modifier: " \u2640 Pregnancy Screen/Test",
                                planOrders: { lab: ['pregnancy test'] }
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['fluid depletion', 'pregnancy'],
                                text: 'These are symptoms that are related to volume depletion. Fluid depletion is a risk of significant nausea and vomiting. If a Soldier is not able to maintain fluid intake due to his or her nausea and vomiting, then short term hospitalization has to be considered until the nausea and vomiting can be controlled. Nausea and vomiting, especially in the mornings, is a common symptom in pregnancy. If a Soldier has a positive pregnancy test or symptoms of nausea during pregnancy, she will require a longer-term plan than the minor-care protocol can accommodate.',
                                ancillaryFind: [
                                    {
                                        type: 'lab',
                                        modifier: 'pregnancy test'
                                    }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: [4, 5],
                        selectAll: false
                    }
                ]
            },
            {
                text: "\u2640 Pregnancy Screen/Test",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Headache (migraine)", noteTag: { target: 'hpi', label: 'headache (migraine)' } },
                    { text: "Heartburn", noteTag: { target: 'hpi', label: 'heartburn' } },
                    { text: "Dizziness", noteTag: { target: 'hpi', label: 'dizziness' } },
                    { text: "Pregnancy", noteTag: { target: 'hpi', label: 'pregnancy' } },
                    { text: "Other symptoms" }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[3],
                                text: "Screen heartburn, headache, dizziness, pregnancy, or other symptoms if present",
                                screenRefs: [{ id: 'C-7', label: 'Heartburn' }, { id: 'F-2', label: 'Headache' }, { id: 'F-1', label: 'Dizziness' }, { id: 'I-2', label: 'Pregnancy' }]
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['vertigo', 'migraines', 'heartburn', 'pregnancy'],
                                text: 'There are many other symptoms that can be associated with nausea and vomiting to include dizziness (vertigo), headaches (migraines) and heartburn. Reflux and regurgitation (return of gastric contents to hypopharynx with little effort) can be seen with heartburn and do not require treatment unless symptomatic.',
                                ancillaryFind: [
                                    {
                                        type: 'lab',
                                        modifier: 'pregnancy test '
                                    }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['nausea', 'vomiting', 'viral illness'],
                                text: 'Handwashing is important to prevent spread of disease. Due to contagion risk, activity modification is important for food handlers and multiple cases or when DFAC food is suspected must be reported to the supervising NCO due to the potential of an outbreak. Diet control is very important in treating nausea and vomiting. Ice chips should be used initially. Once vomiting is controlled, advance to clear liquids (broth, fruit juice, sports drink and caffeine free soda). Start with small sips and slowly advance. Once the Soldier has been able to tolerate liquids for 24 hours, advance to a BRAT (bread, rice, apple sauce, toast) diet of simple carbohydrates. The Soldier with severe or persistent vomiting that is unable to tolerate liquids will require IV fluids. Advise the Soldier to return for medical assistance if the symptoms last more than two days, if blood appears in his vomit or in his stools, or if he becomes dizzy and/or faints upon standing. Vomiting that is severe enough to prevent the Soldier from keeping clear liquids down for 24 hours, severe abdominal pain, or worsening symptoms are also causes for a prompt return visit.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Hand washing protocol. Special food handler precautions. Notify supervising NCO if DFAC food is suspected or multiple cases identified. Initiate a clear liquid diet with broth, sports drinks, clear non-caffeine soft drinks, fruit juice. ice chips to maintain calories and hydration. When vomiting controlled, start BRAT diet of simple carbohydrates. Return to clinic if not improved in 48 hours or any of the red flags or other symptoms develop.',
                                    specLim: ['No food handling, if work in a DFAC, until symptoms have resolved x 48 hours']
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "C-2",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Vomiting Blood or Coffee Grinds, Melena", noteTag: { target: 'hpi', label: 'hematemesis, coffee-ground emesis, or melena' } },
                    { text: "Severe abdominal pain", noteTag: { target: 'hpi', label: 'severe abdominal pain' } },
                    { text: "Significant weight loss", noteTag: { target: 'hpi', label: 'significant weight loss' } }
                ],
                answerOptions: []
            },
            {
                text: "Red Flags?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['intestinal bleed'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” Nausea/ vomiting blood or coffee grinds and melena can be signs of an intestinal bleeding. Melena is a tar like stool with a very pungent odor resulting from the digestion of blood.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Recent hospital stay", noteTag: { target: 'hpi', label: 'recent hospital stay' } },
                    { text: "Recent antibiotics", noteTag: { target: 'hpi', label: 'recent antibiotic use' } },
                    { text: "Bloody diarrhea", noteTag: { target: 'hpi', label: 'bloody diarrhea' } },
                    { text: "H/O inflammatory bowel disease", noteTag: { target: 'hpi', label: 'history of inflammatory bowel disease' } },
                    { text: "Severe abdominal pain", noteTag: { target: 'hpi', label: 'severe abdominal pain' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['clostridium difficile infection', 'invasive infection', 'inflammatory bowel disease', 'ischemic colitis'],
                                text: 'Recent hospitalization and antibiotic use are risk factors for a clostridium difficile infection. Clostridium difficile infections often present with a strong odor and bloody diarrhea and can result in life threatening infections. Bloody diarrhea that is not just on the toilet paper from repetitive irritation or from a gastrointestinal bleed is likely the result of an invasive infection. Visibly bloody diarrhea could also be from inflammatory bowel disease or ischemic colitis. Severe abdominal pain as Soldier appearing in discomfort/distress including moaning, crying, bending over, trouble moving or pain rating of 8+/10.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "> 6 unformed stools in 24 hours", noteTag: { target: 'hpi', label: '> 6 unformed stools in 24 hours' } },
                    { text: "Hypovolemia", noteTag: { target: 'hpi', label: 'hypovolemia' } },
                    { text: "Dizziness", noteTag: { target: 'hpi', label: 'dizziness' } },
                    { text: "3+ days", noteTag: { target: 'hpi', label: 'symptoms 3+ days' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Severe or persistent symptoms may require the use of empiric antibiotics.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['diarrhea'],
                                text: 'Start a clear liquid diet (broth, fruit juice, sports drink, caffeine free soda) for 24 hours. Advance to a BRAT (banana, rice, apple sauce, toast) diet of simple carbohydrates next. Watch for signs of dehydration. Pepto-Bismol (1st line) may be given to the Soldier for the symptomatic control of diarrhea. Discuss with the supervising provider if antibiotics are required when considering to use Imodium (2nd line). Frequent hand washing should be used after using the bathroom and before eating. Food workers must not handle food till after symptoms have resolved. Advise the Soldier to return for medical assistance if the symptoms last more than one week, if symptoms worsen, or if he becomes dizzy and/or faints upon standing.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Medication: bismuth subsalicylate (1st line) as needed, discuss with provider before giving Imodium (2nd line)", "Initiate a clear liquid diet with broth, sports drinks, cler non-caffeine soft drinks, fruit juice, ice chips to maintain calories and hydration. When diarrhea controlled, start BRAT diet of simple carbohydrates.',
                                    medFind: [medList[11], medList[26]],
                                    specLim: ['No food handling, if work in a DFAC, until symptoms have resolved x 48 hours", "Must have access to a restroom within 2 minutes']
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "C-3",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Abnormal Vitals", noteTag: { target: 'hpi', label: 'abnormal vital signs' } },
                    { text: "Abdominal rigidity/rebound (bump chair)", noteTag: [{ target: 'pe', findingKey: 'soft', abnormalKey: 'rigidity' }, { target: 'pe', findingKey: 'noGuarding', abnormalKey: 'reboundTenderness' }] },
                    { text: "Severe pain", noteTag: { target: 'hpi', label: 'severe pain' } },
                    { text: "Fever with jaundice and RUQ pain", noteTag: [{ target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' }, { target: 'pe', findingKey: 'appropriateColor', abnormalKey: 'jaundice' }, { target: 'hpi', label: 'right upper quadrant pain' }] },
                    { text: "Confirmed Pregnancy", noteTag: { target: 'hpi', label: 'confirmed pregnancy' } },
                    { text: "Alcoholism", noteTag: { target: 'hpi', label: 'alcohol use disorder' } },
                    { text: "Immunocompromised", noteTag: { target: 'hpi', label: 'immunocompromised' } },
                    { text: "RLQ Pain", noteTag: { target: 'hpi', label: 'right lower quadrant pain' } }
                ],
                answerOptions: []
            },
            {
                text: "\u2640 Pregnancy Screen/ Test",
                type: "action",
                questionOptions: [],
                answerOptions: [],
            },
            {
                text: "Red Flags?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” Unstable vitals represent a significant health risk. Abdominal rigidity and rebound or significant Soldier discomfort with bumping the Soldier’s stretcher/chair are signs of peritonitis and can represent a surgical abdomen. Level of pain may represent the significance of the underlying disease.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Melena", noteTag: { target: 'hpi', label: 'melena' } },
                    { text: "Coffee grind emesis", noteTag: { target: 'hpi', label: 'coffee-ground emesis' } },
                    { text: "Periumbilical pain", noteTag: { target: 'hpi', label: 'periumbilical pain' } },
                    { text: "Abdominal trauma w/in 72 hours", noteTag: { target: 'hpi', label: 'abdominal trauma within 72 hours' } },
                    { text: "40+ years old", noteTag: { target: 'hpi', label: 'age 40+' } },
                    { text: "Chest pain and nausea", noteTag: { target: 'hpi', label: 'chest pain and nausea' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Suspected melena and coffee grind emesis should be tested and referred to a privileged provider if positive'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 4,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Loss of appetite", noteTag: { target: 'hpi', label: 'loss of appetite' } },
                    { text: "Followed by nausea", noteTag: { target: 'hpi', label: 'pain followed by nausea' } },
                    { text: "Present for 1+ weeks", noteTag: { target: 'hpi', label: 'symptoms present 1+ weeks' } },
                    { text: "Testicular symptoms", noteTag: { target: 'hpi', label: 'testicular symptoms' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['appendicitis', 'pancreatitis', 'pregnancy', 'abdominal trauma'],
                                text: 'Periumbilical pain that moves to the right lower quadrant (RLQ) is a sign of appendicitis. Pancreatitis and appendicitis are often associated with a loss of appetite. Women of childbearing age should have their pregnancy status verified. Abdominal pain in the setting of pregnancy or recent abdominal trauma can signify an underlying issue. Chronic abdominal pain requires further evaluation by a qualified provider. New-onset benign, functional illness in a Soldier 50 plus years old is unlikely and should be evaluated further.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 5,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Nausea/vomiting", noteTag: { target: 'hpi', label: 'nausea and vomiting' } },
                    { text: "Diarrhea", noteTag: { target: 'hpi', label: 'diarrhea' } },
                    { text: "Female pelvic pain", noteTag: { target: 'hpi', label: 'pelvic pain' } },
                    { text: "Constipation x 3 days", noteTag: { target: 'hpi', label: 'constipation x 3 days' } },
                    { text: "Urinary symptoms", noteTag: { target: 'hpi', label: 'urinary symptoms' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['appendicitis', 'pancreatitis', 'pregnancy', 'abdominal trauma'],
                                text: 'Periumbilical pain that moves to the right lower quadrant (RLQ) is a sign of appendicitis. Pancreatitis and appendicitis are often associated with a loss of appetite. Women of childbearing age should have their pregnancy status verified. Abdominal pain in the setting of pregnancy or recent abdominal trauma can signify an underlying issue. Chronic abdominal pain requires further evaluation by a qualified provider. New-onset benign, functional illness in a Soldier 50 plus years old is unlikely and should be evaluated further.'
                            }
                        ],
                        disposition: [
                            {
                                ...Disposition[3],
                                text: "Screen nausea, diarrhea, pelvic pain, constipation, heartburn, urinary Sx, or other symptoms",
                                screenRefs: [{ id: 'C-1', label: 'Nausea/Vomiting' }, { id: 'C-2', label: 'Diarrhea' }, { id: 'I-4', label: 'Pelvic Pain' }, { id: 'C-5', label: 'Constipation' }, { id: 'C-7', label: 'Heartburn' }, { id: 'E-1', label: 'Painful Urination' }]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['gas', 'constipation', 'stress', 'viral illness'],
                                text: 'After significant underlying diseases have been ruled out, many causes of abdominal pain are not identified in the acute setting. Gas pain, constipation, stress are some of the potential other causes of the pain. The pain usually resolves on its own. Initial treatment includes hydration and a well-balanced, high fiber diet to help with any potential issues with constipation. A food diary looks for potential triggers. Follow-up if symptoms worsen, red flags, new symptoms, or no improvement in three days.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Initiate hydration with 8 glasses of water per day and a well-balanced, high fiber diet. Maintain a food diary to see if the symptoms are related to a particular food. Follow-up in 3 days if the symptoms have not resolved or earlier if symptoms worsen, new symptoms develop, or red flags become present',
                                    specLim: ['No running, jumping, riding in vehicle over uneven terrain', 'Aerobic activity at own pace/ distance', 'abdominal training at own intensity/ rep']
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "C-4",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Toilette FULL of Blood", noteTag: { target: 'hpi', label: 'toilet full of blood' } },
                    { text: "Vomiting Blood or Coffee Grinds", noteTag: { target: 'hpi', label: 'hematemesis or coffee-ground emesis' } },
                    { text: "Melena", noteTag: { target: 'hpi', label: 'melena' } },
                    { text: "Lightheaded", noteTag: { target: 'hpi', label: 'lightheadedness' } }
                ],
                answerOptions: []
            },
            {
                text: "Red Flags?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: "Hemocult positive, Unable to obtain stool sample"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['instestinal bleed'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of hemodynamically significant stomach/ intestinal bleeding.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "weight loss", noteTag: { target: 'hpi', label: 'weight loss' } },
                    { text: "Night sweats", noteTag: { target: 'hpi', label: 'night sweats' } },
                    { text: "Family H/O early GI cancer", noteTag: { target: 'hpi', label: 'family history of early GI cancer' } },
                    { text: "Change in stool", noteTag: { target: 'hpi', label: 'change in stool' } },
                    { text: "Mucous with stool", noteTag: { target: 'hpi', label: 'mucus in stool' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['hypotension', 'intestinal bleed', 'hemorrhoid', 'anal fissure'],
                                text: 'Feeling lightheaded and orthostatic hypotension can be signs of significant blood loss. Hemoccult stool test can identify blood in the stool. Blood only on the outside of the stool or toilet paper is more likely to be from a hemorrhoid or anal fissure. If a stool sample cannot be obtained except by a rectal exam, then refer as “Provider Now” for the rectal exam. If a hemoccult stool test is not available, then Soldiers with blood on the outside of the stool or on the toilet paper only should be considered as negative. Blood mixed in with the stool should be treated as positive. If you are unsure, consider it positive.',
                                ancillaryFind: [
                                    {
                                        type: 'lab',
                                        modifier: 'hemoccult stool'
                                    }
                                ]
                            }
                        ],
                        disposition: [Disposition[0]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "H/O anal sex", noteTag: { target: 'hpi', label: 'history of anal intercourse' } },
                    { text: "Low back problems", noteTag: { target: 'hpi', label: 'low back problems' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['cancer', 'inflammatory bowel disease', 'invasive gastroenteritis'],
                                text: 'These are symptoms of more concerning disease processes to include cancer with a family history of colon cancer before 45 years old, inflammatory bowel disease, and invasive gastroenteritis.'
                            }
                        ],
                        disposition: [Disposition[1]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['hemorrhoids', 'anal fissure'],
                                text: 'Hemorrhoids are enlarged veins around the rectum that protrude; get rubbed; and/or become painful from inflammation related to a small clot forming within the vein. Hemorrhoids are not dangerous but can be extremely uncomfortable. A Soldier who has a history of hemorrhoids or anal fissure and then develops similar symptoms likely has a recurrence. Soldier should be instructed on avoiding constipation since it is a common cause of hemorrhoids and anal fissures. Most people with itching (and no other symptoms) do not have a serious disease.", "MCP for hemorrhoids and anal fissures. To decrease the amount of irritation, the stool needs to be soft. Advise the Soldier to ensure adequate intake of fluids (8 glasses a day), eat foods high in fiber like bran cereal and fresh fruits and vegetables, and spend less than five minutes on the toilet at a time. Increase fiber slowly as too much fiber at once may cause stomach cramping and gas. Tell the Soldier that the area should be kept clean by washing with warm water and blotting (rather than wiping) dry. Sitting in warm water can improve healing. Polyethylene glycol (1st line) or docusate sodium (2nd line) can be used to help keep the stool soft. Hydrocortisone and pramoxine cream (3rd line) can be used if needed for inflammation and pain. Instruct the Soldier in its use and to return for evaluation if the symptoms worsen, new symptoms develop, or symptoms last longer than one week or recurs.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: '',
                                    medFind: [medList[36], medList[15], medList[22]]
                                }
                            }
                        ],
                        disposition: [Disposition[2]],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "C-5",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Diarrhea at night", noteTag: { target: 'hpi', label: 'nocturnal diarrhea' } },
                    { text: "Iron deficiency anemia", noteTag: { target: 'hpi', label: 'iron deficiency anemia' } },
                    { text: "Vomiting", noteTag: { target: 'hpi', label: 'vomiting' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Weight change", noteTag: { target: 'hpi', label: 'weight change' } },
                    { text: "Fatigue", noteTag: { target: 'hpi', label: 'fatigue' } },
                    { text: "Temperature sensitivity", noteTag: { target: 'hpi', label: 'temperature sensitivity' } },
                    { text: "Depression", noteTag: { target: 'hpi', label: 'depression' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['hypothyroidism'],
                                text: 'These are symptoms of hypothyroidism. Soldiers that screen positive for possible hypothyroidism should be referred for further evaluation.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Rectal bleeding?",
                type: "choice",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[3],
                                text: "Screen rectal bleeding or other symptoms if present",
                                screenRefs: [{ id: 'C-4', label: 'Rectal Bleeding' }]
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['internal bleed'],
                                text: 'Rectal bleeding can be a sign of significant internal bleeding that requires further evaluation.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['constipation'],
                                text: 'The most important step in treating constipation is to alter the diet so that it contains plenty of fiber. Fiber is that part of food which is not absorbed into the body but instead remains in the intestines and absorbs water to form the bulk of the bowel movements. Without proper bulk, the large and small intestines cannot work properly, and this causes constipation. Fiber is present in bran cereal, whole wheat bread, fresh fruits, and vegetables. Ensure that the Soldier is taking adequate water (8 glasses a day). Laxatives can be used on a one-time basis but should not be used repeatedly because the body can become dependent on them. After the bisacodyl, use polyethylene glycol for two weeks (1st line) or docusate sodium for one week (2nd line) to prevent recurrence. Not everyone has a bowel movement every day. Bowel movements may occur as often as three times a day or once every three days and still be normal. Discomfort and a change in pattern are more reliable guides to a diagnosis of constipation. Instruct the Soldier to return for medical assistance if abdominal pain develops, if the interval between movements is three days or longer, or if blood appears in his or her stool.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Counsel the Soldier to drink 8 glasses of water per day and eat foods that are high in fiber. Medication: bisacodyl for acute constipation followed by a polyethylene glycol for 2 weeks (1st line) or docusate sodium for 1 week (2nd line). Return to clinic for blood in stool, abdominal pain, or not having a BM for 3 days',
                                    medFind: [medList[36], medList[15]]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "C-6",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Airway compromise", noteTag: { target: 'hpi', label: 'airway compromise' } },
                    { text: "Coughing, choking when swallowing", noteTag: { target: 'hpi', label: 'coughing or choking when swallowing' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply",
                type: "initial",
                questionOptions: [
                    { text: 'Red Flags' },
                    { text: 'Sudden onset during eating', noteTag: { target: 'hpi', label: 'sudden onset during eating' } },
                    { text: 'Inability to swallow (drooling)', noteTag: [{ target: 'hpi', label: 'inability to swallow' }, { target: 'pe', findingKey: 'noDrooling', abnormalKey: 'drooling' }] }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: "Include glucagon if unable to transport within 24 hours of onset",
                                planInstructions: ['glucagon administered if transport is delayed beyond 24 hours from onset']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['airway compromise'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” Airway compromise is an emergency. Coughing, choking, or nasal regurgitation when initiating a swallow is a sign of decreased ability to maintain the airway. The Soldier is at risk for aspiration.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['acute food obstruction'],
                                text: 'Most common cause of dysphagia in an adult is an acute food obstruction. It is often due to swallowing a piece of meat that has not been fully chewed. Food obstruction will present with a feeling of something stuck in the throat and decreased or inability to swallow. The obstruction must be removed promptly. Complete obstruction should undergo an emergent endoscopy. A partial obstruction should undergo endoscopy within 24 hours. The esophagus can start to ulcerate and the risk of esophageal perforation increases after 24 hours. If endoscopic evaluation/ treatment is not available within 24 hours, see the treatment protocol below.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Do not administer meat tenderizers to Soldiers with an esophageal food impaction. It could cause serious esophageal injury. Glucagon can be administered to relax the esophagus as an initial attempt for the Soldier to spontaneously pass the food bolus when a referral for an endoscopic evaluation/ treatment is not available. Treatment must be prescribed by a supervising privileged provider.',
                                    medFind: [medList[19]],
                                    ancillaryFind: [
                                        {
                                            type: 'refer',
                                            modifier: 'endoscopy'
                                        }
                                    ]
                                }
                            }

                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Started before a sore throat?",
                type: "choice",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Other causes of dysphagia not related to a sore throat should be evaluated by the AEM.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [
                            {
                                ...Disposition[3],
                                text: "Screen sore throat or other symptoms if present",
                                screenRefs: [{ id: 'A-1', label: 'Sore Throat' }]
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Dysphagia frequently accompanies a severe sore throat. However, MAKE CERTAIN that dysphagia did not precede the sore throat. Causes of dysphagia not associated with a sore throat may require a more extensive evaluation.'
                            }
                        ],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
        ]
    },
    {
        id: "C-7",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Vomiting Blood or Coffee Grinds", noteTag: { target: 'hpi', label: 'hematemesis or coffee-ground emesis' } },
                    { text: "Melena", noteTag: { target: 'hpi', label: 'melena' } },
                    { text: "Angina", noteTag: { target: 'hpi', label: 'angina' } },
                    { text: "SOB", noteTag: { target: 'hpi', label: 'shortness of breath' } },
                    { text: "Radiation to Back", noteTag: { target: 'hpi', label: 'pain radiating to the back' } }
                ],
                answerOptions: []
            },
            {
                text: "Red Flags?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: 'Oxygen, EKG, chewable aspirin',
                                planInstructions: ['oxygen applied', 'EKG obtained']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['myocardial infarction', 'bleeding ulcer', 'dissecting aortic aneurysm'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems. Angina (substernal chest pressure, worse with exercise), shortness of breath, tachycardia, lightheaded, sweating, shoulder or jaw pain can be signs and symptoms of a myocardial infarction. Obtain an EKG and give aspirin (if no signs of bleeding). Do not wait to provide oxygen, give aspirin, and start IV before notifying the supervising privileged provider. Vomiting blood or coffee grinds and melena are signs of a bleeding ulcer. Tearing pain that radiates to the back is a sign of a dissecting aortic aneurysm.',
                                ancillaryFind: [
                                    {
                                        type: 'med',
                                        modifier: 'aspirin'
                                    },
                                    {
                                        type: 'protocol',
                                        modifier: 'ekg'
                                    }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Tachycardia", noteTag: { target: 'pe', findingKey: 'normalRate', abnormalKey: 'tachycardia' } },
                    { text: "Sweating", noteTag: { target: 'pe', findingKey: 'skinDry', abnormalKey: 'diaphoretic' } },
                    { text: "Shoulder/Jaw Pain", noteTag: { target: 'hpi', label: 'shoulder or jaw pain' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: "Oxygen, EKG, chewable aspirin",
                                planInstructions: ['oxygen applied', 'EKG obtained']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['myocardial infarction', 'bleeding ulcer', 'dissecting aortic aneurysm'],
                                text: 'Oxygen, EKG, and chewable aspirin. Angina (substernal chest pressure, worse with exercise), shortness of breath, tachycardia, lightheaded, sweating, shoulder or jaw pain can be signs and symptoms of a myocardial infarction. Obtain an EKG and give aspirin (if no signs of bleeding). Do not wait to provide oxygen, give aspirin, and start IV before notifying the supervising privileged provider. Vomiting blood or coffee grinds and melena are signs of a bleeding ulcer. Tearing pain that radiates to the back is a sign of a dissecting aortic aneurysm.',
                                ancillaryFind: [
                                    {
                                        type: 'med',
                                        modifier: 'aspirin'
                                    },
                                    {
                                        type: 'protocol',
                                        modifier: 'ekg'
                                    }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "> 2 weeks", noteTag: { target: 'hpi', label: 'symptoms > 2 weeks' } },
                    { text: "History of ulcer", noteTag: { target: 'hpi', label: 'history of ulcer' } },
                    { text: "Unexplained wt loss", noteTag: { target: 'hpi', label: 'unexplained weight loss' } },
                    { text: "Anorexia, vomiting", noteTag: { target: 'hpi', label: 'anorexia and vomiting' } },
                    { text: "Dysphagia", noteTag: { target: 'hpi', label: 'dysphagia' } },
                    { text: "Odynophagia", noteTag: { target: 'hpi', label: 'odynophagia' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['gastritis', 'ulcer', 'cancer', 'pancreatitis', 'esophagitis', 'GERD'],
                                text: 'These are symptoms that suggest a more chronic condition than just heartburn. History of an ulcer suggests gastritis or another ulcer. Unexplained weight loss is a sign of cancer. Anorexia and vomiting are signs of pancreatitis. Dysphagia and odynophagia are signs of esophagitis and chronic gastroesophageal reflux disease.'
                            }
                        ],
                        disposition: [Disposition[1]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 4,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Classic symptoms of heartburn?",
                type: "choice",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[2],
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['GERD'],
                                text: 'It occurs due to the passage of gastric contents into the esophagus. It is a normal physiologic process that can result in brief episodes of heartburn. Overeating, tobacco, alcohol, overweight, stress, certain foods can act as triggers to increase the frequency of heartburn.", "Instruct Soldier on lifestyle modifications: weight loss if overweight, smoking cessation if indicated, and elevation of head of bed, avoidance of chocolate/caffeine/spicy foods/ alcohol/other foods that exacerbate symptoms. Ranitidine (histamine 2 receptor antagonist) as needed for symptoms. Ranitidine reaches peak of action about 2.5 hours after taking and lasts around 8 hours. Return if symptoms are not controlled with minor-care measures, new symptoms arise, or Soldier is having to take the over the counter medication more than once per week.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: '*NOTE: updated clinical practice - Ranitidine is no longer used* Medication: Ranitidine as needed (up to 2 doses in 24 hours) Lifestyle modification: weight loss if indicated, smoking cessation if indicated, elevation of head of bed, avoidance of foods that make it worse. Return to clinic if any of the red flags or other symptoms develop, not improved with Minor Care Protocol, or taking ranitidine more than once per week on average.',
                                    medFind: [medList[40]]
                                }
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [
                            {
                                ...Disposition[3],
                                text: "Screen other symptoms if present"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Soldier without the previous concerning symptoms and classic heartburn symptoms can be treated with over the counter medications and lifestyle changes. If other symptoms are present, he or she should be screened for those symptoms.'
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "D-1",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Cyanosis", noteTag: { target: 'pe', findingKey: 'appropriateColor', abnormalKey: 'cyanosisDerm' } },
                    { text: "Ancillary muscles", noteTag: { target: 'pe', findingKey: 'noAccessoryMuscleUse', abnormalKey: 'accessoryMuscleUse' } },
                    { text: "SpO2<90%", noteTag: { target: 'hpi', label: 'SpO2 < 90%' } },
                    { text: "SIRS Criteria", noteTag: { target: 'hpi', label: 'meets SIRS criteria' } },
                    { text: "Airway Swelling", noteTag: { target: 'hpi', label: 'airway swelling' } },
                    { text: "Hives", noteTag: { target: 'pe', findingKey: 'noRashes', abnormalKey: 'rashSpecify' } },
                    { text: "Altered Mental Status (AMS)", noteTag: { target: 'pe', findingKey: 'aoX4', abnormalKey: 'confused' } }
                ],
                answerOptions: []
            },
            {
                text: "Red Flags?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], modifier: "Oxygen, EKG, IV", planInstructions: ['oxygen applied', 'EKG obtained', 'IV access established with fluids at TKO'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now”. Start the Soldier on oxygen with non-rebreather mask at 10 Liters/ minute, start an IV and IVF at TKO and obtain EKG if available. They can be signs of significant underlying medical problems.',
                                ancillaryFind: [
                                    {
                                        type: 'protocol',
                                        modifier: 'EKG'
                                    },
                                    {
                                        type: 'protocol',
                                        modifier: 'IV and IVF at TKO'
                                    }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Irregular pulse", noteTag: { target: 'pe', findingKey: 'regularRhythm', abnormalKey: 'irregularRhythm' } },
                    { text: "Sweating", noteTag: { target: 'pe', findingKey: 'skinDry', abnormalKey: 'diaphoretic' } },
                    { text: "Chest, shoulder, jaw pain or pressure", noteTag: { target: 'hpi', label: 'chest, shoulder, or jaw pain or pressure' } },
                    { text: "H/O or FH of heart problems", noteTag: { target: 'hpi', label: 'personal or family history of heart problems' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: "Oxygen, EKG, IV, Aspirin 325mg",
                                planInstructions: ['oxygen applied', 'EKG obtained', 'IV access established']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['myocardial infarction', 'pulmonary embolism', 'arrhythmia'],
                                text: 'Tachycardia, sweating, pain or pressure in the chest, shoulder, or jaw can be symptoms of a myocardial infarction. Chest pain and tachycardia can also be signs of a pulmonary embolism. Irregular pulse identifies an arrhythmia. Do not wait to provide oxygen, give aspirin, and start IV before notifying the supervising privileged provider.',
                                ancillaryFind: [
                                    {
                                        type: 'med',
                                        modifier: 'aspirin'
                                    },
                                    {
                                        type: 'protocol',
                                        modifier: 'EKG'
                                    },
                                    {
                                        type: 'protocol',
                                        modifier: 'Oxygen'
                                    }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Elevated temperature", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "Productive cough", noteTag: { target: 'hpi', label: 'productive cough' } },
                    { text: "Symptoms > 10 days", noteTag: { target: 'hpi', label: 'symptoms > 10 days' } },
                    { text: "H/O asthma wheeze", noteTag: [{ target: 'hpi', label: 'history of asthma' }, { target: 'pe', findingKey: 'noWheezes', abnormalKey: 'wheezing' }] }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['pneumonia', 'viral illness', 'asthma'],
                                text: 'Screens for other medical conditions requiring further evaluation. Productive cough and elevated temperature are signs of pneumonia. Symptoms lasting longer than 10 days may not be viral. History of asthma or wheezing screens for an asthma exacerbation.'
                            }
                        ],
                        disposition: [Disposition[1]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 4,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Cold like symptoms", noteTag: { target: 'hpi', label: 'cold-like symptoms' } },
                    { text: "Allergy symptoms", noteTag: { target: 'hpi', label: 'allergy symptoms' } },
                    { text: "H/O panic attacks", noteTag: { target: 'hpi', label: 'history of panic attacks' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[2], screenRefs: [{ id: 'A-3', label: 'Cold Symptoms' }, { id: 'F-5', label: 'Anxiety' }] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Identifies conditions that are self-limited or can be treated with a minor-care protocol.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['cold'],
                                text: 'Counsel the Soldier to drink plenty of fluids and rest, cover their mouth when they cough and wash hands to prevent spread. Ibuprofen for pain, acetaminophen for elevated temperature, decongestant for nasal congestion, guaifenesin for mucous, or antihistamine for allergies. Return to clinic if not improving within one week, worsening symptoms, fever, new sinus pain, lightheadedness, or pain in the neck.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Cold or allergy symptoms: A-3 Minor Care Protocol',
                                    medFind: [medList[23], medList[0], medList[32], medList[20], medList[27]]
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['panic attack'],
                                text: 'Check EKG. If EKG is normal, initiate observed deep breathing exercises. Place a pulse oximeter on the Soldier’s finger. Have the Soldier lay back at a 45 degree angle with legs uncrossed and initiate diaphragmatic breathing exercises with deep, slow inhalation over 4 seconds and exhalation over another 4 second count. If the SpO2 starts to drop, disposition the Soldier as “Provider Now”. Refer Soldier to Behavioral Health after initial panic attack decreases in intensity.',
                                assocMcp: {
                                    type: 'mcp',
                                    ancillaryFind: [
                                        {
                                            type: 'refer',
                                            modifier: 'Behavioral Health'
                                        },
                                        {
                                            type: 'protocol',
                                            modifier: 'EKG'
                                        }
                                    ]

                                }
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[1]],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "D-2",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Irregular Pulse", noteTag: { target: 'pe', findingKey: 'regularRhythm', abnormalKey: 'irregularRhythm' } },
                    { text: "H/O or FH of Heart Problems", noteTag: { target: 'hpi', label: 'personal or family history of heart problems' } },
                    { text: "Shoulder, jaw pain or pressure", noteTag: { target: 'hpi', label: 'shoulder or jaw pain or pressure' } }
                ],
                answerOptions: []
            },
            {
                text: "EKG",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Abnormal vitals", noteTag: { target: 'hpi', label: 'abnormal vital signs' } },
                    { text: "Abnormal EKG", noteTag: { target: 'hpi', label: 'abnormal EKG' } },
                    { text: "40+ years old", noteTag: { target: 'hpi', label: 'age 40+' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['myocardial infarction', 'pulmonary embolism', 'arrhythmia'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now”. Start them on oxygen with a nasal cannula at four-six liters/ minute, start an IV and IVF at TKO, give a chewable aspirin. These can be signs of significant underlying medical problems., ',
                                ancillaryFind: [
                                    {
                                        type: 'protocol',
                                        modifier: 'EKG'
                                    },
                                    {
                                        type: 'med',
                                        modifier: 'Aspirin'
                                    },
                                    {
                                        type: 'protocol',
                                        modifier: 'O2 nasal cannula 4-6 liters/min'
                                    },
                                    {
                                        type: 'protocol',
                                        modifier: 'IV / IVF TKO'
                                    }
                                ]
                            },
                            {
                                type: 'dmp',
                                ddx: ['myocardial infarction', 'pulmonary embolism', 'arrhythmia'],
                                text: 'Obtain an EKG if available. Tachycardia, sweating, pain, and pressure in the chest, shoulder, or jaw can be symptoms of a myocardial infarction. Note that diabetics and women can present atypically. Chest pain and tachycardia can also be signs of a pulmonary embolism or arrhythmia. Do not wait to provide oxygen, give aspirin, and start IV before notifying the supervising privileged provider.',
                                ancillaryFind: [
                                    {
                                        type: 'rad',
                                        modifier: 'EKG'
                                    },
                                    {
                                        type: 'med',
                                        modifier: 'Aspirin'
                                    },
                                    {
                                        type: 'med',
                                        modifier: 'O2 nasal cannula 4-6 liters/min'
                                    },
                                    {
                                        type: 'med',
                                        modifier: 'IV / IVF TKO'
                                    }
                                ]
                            }
                        ],
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: "Oxygen, EKG, Aspirin 325mg",
                                planInstructions: ['oxygen applied via nasal cannula at 4-6 L/min', 'EKG obtained']
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Productive cough >7 days", noteTag: { target: 'hpi', label: 'productive cough > 7 days' } },
                    { text: "Elevated temperature", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "Symptoms > 10 days", noteTag: { target: 'hpi', label: 'symptoms > 10 days' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['pneumonia', 'rib fracture'],
                                text: 'Elevated temperature and productive cough screens for pneumonia. Recent chest trauma screens for multiple etiologies to include a rib fracture.',
                                ancillaryFind: [
                                    {
                                        type: 'rad',
                                        modifier: 'chest x-ray'
                                    }
                                ]
                            }
                        ],
                        disposition: [Disposition[1]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 4,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Cold like symptoms", noteTag: { target: 'hpi', label: 'cold-like symptoms' } },
                    { text: "Reproducible chest pain", noteTag: { target: 'pe', findingKey: 'nonTenderChest', abnormalKey: 'tendernessChest' } },
                    { text: "Heartburn", noteTag: { target: 'hpi', label: 'heartburn' } },
                    { text: "H/O panic attacks", noteTag: { target: 'hpi', label: 'history of panic attacks' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['cold'],
                                text: 'See Protocol A-3. Must discuss with supervising privileged provider before Soldier leaves screening area.',
                                assocMcp: {
                                    text: 'Counsel the Soldier to drink plenty of fluids, get plenty of rest, and to cover their mouth when coughing and wash their hands to prevent spread. Stop or limit smoking. Ibuprofen for pain, Acetaminophen for elevated temperature, decongestant for nasal congestion, guaifenesin for mucous, or antihistamine for allergies. Return if it does not improve in 7 days, worsening symptoms, develop sinus pain, lightheaded, neck pain, or fever.',
                                    medFind: [
                                        { ...medList[23] },
                                        { ...medList[0] },
                                        { ...medList[32] },
                                        { ...medList[20] }
                                    ],
                                    specLim: [
                                        'Consider quarters/ contagious precautions while febrile',
                                        'Aerobic training at own pace/distance x 3 days',
                                        'Limit exposure to temperatures below < 50° F'
                                    ]
                                },
                            },
                            {
                                type: 'dmp',
                                ddx: ['panic attack'],
                                text: '(chest tightness, palpitations, anxious, lightheaded): Check EKG. If EKG is normal, initiate observed deep breathing exercises. Place a pulse oximeter on the Soldier’s finger. Have the Soldier lay back at a 45 degree angle with legs uncrossed and initiate diaphragmatic breathing exercises with deep, slow inhalation over 4 seconds and exhalation over another 4 second count. If the SpO2 starts to drop, disposition the Soldier as “Provider Now”. Refer Soldier to behavioral health after initial panic attack decreases in intensity. Must discuss with supervising privileged provider before Soldier leaves screening area',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Check EKG. Monitor pulse oximeter. Supervised deep breathing exercises. Referral to provider now if oxygenation decreases or symptoms do not resolve. Refer to behavioral health after dyspnea symptoms have resolved',
                                    ancillaryFind: [
                                        {
                                            type: 'refer',
                                            modifier: 'behavioral health'
                                        }
                                    ],
                                    specLim: [
                                        'Limit exposure to temperatures below < 50° F'
                                    ]
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['costochondritis', 'Tietze Syndrome'],
                                text: 'Pain must be reproducible and directly correspond to a supporting history. Medications: ibuprofen as needed for muscle complaints. Return to clinic if pain increases, lasts longer than three days, shortness of breath/ dizziness/ or new symptoms develop. Must discuss with supervising privileged provider before Soldier leaves screening area.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'ibuprofen or acetaminophen for pain, analgesic balm for muscle/tendons. Temporary profile x 3 days if needed. Return to the clinic if pain increases, not improved in four days, shortness of breath/dizziness/or new symptoms develop.',
                                    ancillaryFind: [],
                                    specLim: [
                                        'May lift, push up to 25 lbs'
                                    ]
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['GERD', 'heartburn'],
                                text: 'Must discuss with supervising privileged provider before Soldier leaves screening area. This occurs due to the passage of gastric contents into the esophagus. It is a normal physiologic process that can result in brief episodes of heartburn. Overeating, tobacco, alcohol, overweight, stress, certain foods can act as triggers to increase the frequency of heartburn.", "Instruct Soldier on lifestyle modifications: weight loss if overweight, smoking cessation if indicated, and elevation of head of bed, avoidance of chocolate/caffeine/spicy foods/ alcohol/other foods that exacerbate symptoms. Ranitidine (histamine 2 receptor antagonist) as needed for symptoms. Ranitidine reaches peak of action about 2.5 hours after taking and lasts around 8 hours. Return if symptoms are not controlled with minor-care measures, new symptoms arise, or Soldier is having to take the over the counter medication more than once per week.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: '*NOTE: updated clinical practice - Ranitidine is no longer used* Medication: Ranitidine as needed (up to 2 doses in 24 hours) Lifestyle modification: weight loss if indicated, smoking cessation if indicated, elevation of head of bed, avoidance of foods that make it worse. Return to clinic if any of the red flags or other symptoms develop, not improved with Minor Care Protocol, or taking ranitidine more than once per week on average.',
                                    medFind: [medList[40]]
                                }
                            }
                        ],
                        disposition: [{ ...Disposition[2], screenRefs: [{ id: 'A-3', label: 'Cold Symptoms' }, { id: 'C-7', label: 'Heartburn' }, { id: 'F-5', label: 'Anxiety' }] }],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: ' Conditions that are not identified should be referred to the AEM for further evaluation.'
                            }
                        ],
                        disposition: [Disposition[1]],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "E-1",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Systemic Inflammatory Response Syndrome", noteTag: { target: 'hpi', label: 'systemic inflammatory response syndrome' } },
                    { text: "Flank Pain", noteTag: { target: 'hpi', label: 'flank pain' } },
                    { text: "Severe Abdominal Pain", noteTag: { target: 'hpi', label: 'severe abdominal pain' } },
                    { text: "Gross Hematuria or Passing Blood Clots", noteTag: { target: 'hpi', label: 'gross hematuria or passing blood clots' } }
                ],
                answerOptions: []
            },
            {
                text: "\u2640  Pregnancy Test",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Fever T>100.4", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "H/O diabetes", noteTag: { target: 'hpi', label: 'history of diabetes' } },
                    { text: "Nausea and vomiting", noteTag: { target: 'hpi', label: 'nausea and vomiting' } },
                    { text: "Vaginal symptoms", noteTag: { target: 'hpi', label: 'vaginal symptoms' } },
                    { text: "Vulvar ulcer", noteTag: { target: 'pe', findingKey: 'normalAppearanceGyn', abnormalKey: 'lesionUlcerGyn' } },
                    { text: "Pain with intercourse", noteTag: { target: 'hpi', label: 'dyspareunia' } },
                    { text: "Cola colored urine", noteTag: { target: 'hpi', label: 'cola-colored urine' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems. '
                            },
                            {
                                type: 'dmp',
                                ddx: ['urinary tract infection', 'kidney infection', 'systemic infection', 'diabetes'],
                                text: 'Urinary tract infections can get worse if not promptly treated. Urinary tract infection can progress to a kidney infection and then a systemic infection through the blood. Uncontrolled diabetes can present with increased urination and nausea with vomiting. Complaints requiring an invasive exam are referred to the supervising privileged provider.',
                                ancillaryFind: [
                                    {
                                        type: 'lab',
                                        modifier: "urinalysis, urine culture if available"
                                    },
                                    {
                                        type: 'lab',
                                        modifier: "pregnancy test"
                                    }
                                ]
                            }
                        ],
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: "UA, urine culture if available",
                                planOrders: { lab: ['urinalysis', 'urine culture if available'] }
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Male" },
                    { text: "H/O kidney stones", noteTag: { target: 'hpi', label: 'history of kidney stones' } },
                    { text: "Pregnant", noteTag: { target: 'hpi', label: 'pregnant' } },
                    { text: "Recent urinary catheter", noteTag: { target: 'hpi', label: 'recent urinary catheterization' } },
                    { text: "Red urine, not menstrual cycle related", noteTag: { target: 'hpi', label: 'red urine unrelated to menstruation' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['kidney stone', 'recurrent urinary tract infection', 'atypical bacterial infection', 'STD', 'hematuria'],
                                text: 'Urinary complaints in a male are more likely to be something other than a urinary tract infection. Recurrent urinary tract infections (UTIs), recent urinary catheterization, and immunocompromised are more likely to have an atypical bacterial infection.',
                                ancillaryFind: [
                                    {
                                        type: 'lab',
                                        modifier: 'urinalysis, urine culture'
                                    }
                                ]
                            }
                        ],
                        disposition: [
                            {
                                ...Disposition[1],
                                modifier: "UA, urine culture if available",
                                planOrders: { lab: ['urinalysis', 'urine culture if available'] }
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['cystitis (urinary tract infection)'],
                                text: 'UA and urine culture should be completed if resources are available. A Soldier with symptoms consistent with a UTI can be empirically treated without a urinalysis after ruling out any history that would increase the Soldier’s risk and determining any allergies to medications. Instruct the Soldier about the importance of increasing fluid intake to flush out the bacteria. OTC medication: phenazopyridine as needed for pain. Instruct the Soldier that it will likely dye his or her urine orange. It may also stain contact lenses from transferring the dye from the fingers to the contacts, if worn. Antibiotics: Trimethoprim/ Sulfamethoxazole is the first line agent. Nitrofurantoin is the second line agent if the Soldier is allergic to sulfa drugs or there is local resistance to the first line agent. Return to clinic if symptoms are not improving within 24 hours, development of new symptoms, or worsening symptoms despite treatment.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'drink 8+ glasses of water/day. Phenazopyridine as needed. Counsel on it changing urine orange and potential to dye contacts. First line agent: trimethoprim/sulfamethoxazole. if the MTF antibiotic resistance is greater than 20% or patient has sulfa allergy, use second line agent. Second line agent: nitrofurantoin, if the patient reports an allergy to nitrofurantoin. refer to AEM. Return to clinic if symptoms not improving within 24 hours, development of new symptoms, worsening symptoms ',
                                    medFind: [medList[35], medList[42], medList[31]]
                                }
                            }
                        ],
                        disposition: [Disposition[2]],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "E-2",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Pain with testes supported", noteTag: { target: 'hpi', label: 'pain with testes supported' } },
                    { text: "Suspect Stress Fracture (increased with weight bearing or during exercise, endurance training, change in exercise routine)", noteTag: { target: 'hpi', label: 'suspected stress fracture' } },
                    { text: "Severe Pain", noteTag: { target: 'hpi', label: 'severe pain' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Nausea and vomiting", noteTag: { target: 'hpi', label: 'nausea and vomiting' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: 'Stress fracture: crutches with toe touching weight bearing',
                                planInstructions: ['crutches issued with toe-touch weight bearing for suspected stress fracture']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['testicular torsion', 'hernia', 'stress fracture'],
                                text: 'Severe pain at rest with the testes supported can be a sign of testicular torsion or a hernia. Immediate referral is needed for further evaluation and potential treatment. Pain with standing or increasing during exercise can be a sign of a stress fracture of the hip. Change in activity or endurance training are risk factors for a stress fracture. Suspected stress fractures should be toe touch weight bearing and get immediate evaluation. Nausea and vomiting could represent severe pain or be a sign of a hernia.',
                                ancillaryFind: [
                                    {
                                        type: 'protocol',
                                        modifier: 'crutches. toe touching weight bearing'
                                    }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Hematuria?",
                type: "choice",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['Sexually transmitted Infection', 'hip injury'],
                                text: 'Pain that has lasted for over 2 weeks is less likely to be an acute muscle strain and could represent an injury to the hip joint requiring further evaluation. Urologic symptoms, like hematuria, require further evaluation.',
                                ancillaryFind: [
                                    {
                                        type: 'lab',
                                        modifier: 'UA, urine culture'
                                    },
                                    {
                                        type: 'lab',
                                        modifier: 'STD screen'
                                    },
                                ]
                            }
                        ],
                        disposition: [
                            {
                                ...Disposition[1],
                                modifier: 'STD Screen and UA',
                                planOrders: { lab: ['STD screen', 'urinalysis'] }
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['epididymitis'],
                                text: 'Pain is often improved with testicular support. Instruct the Soldier on the importance of wearing supportive underwear (briefs, jock strap), application of ice to decrease the swelling. Medication: ibuprofen, acetaminophen, topical muscle balm, ice and heat as needed for pain, inflammation, and swelling or ketorolac for moderate pain.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Intermittent ice and testicular support if improved with support Activity modification as appropriate Medication: Ibuprofen (1st line) and ketorolac (2nd line) as needed for moderate pain Provide screening, treatment, and counseling if present with urologic symptoms. RTC if worsening pain, new symptoms arise, or not improved within 1 week',
                                    medFind: [medList[23], medList[24]],
                                    specLim: ['Walk at own pace/distance', 'No running, jumping, riding in military vehicle over uneven terrain', 'May stand for up to 15min']
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['muscle/tendon strain'],
                                text: 'Pain is often worse with activity. Instruct the Soldier on the home exercise program in accordance with local protocol. Medication: ibuprofen, acetaminophen, topical muscle balm, ice and heat as needed for pain, inflammation, and swelling or ketorolac for moderate pain. Activity modification. Return to clinic if symptoms are not improving within 48 hours, development of new symptoms, or worsening symptoms',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Provide home exercise program, intermittent ice or heat IAW local protocol if worse with activity',
                                    medFind: [medList[23], medList[0], medList[28]],
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['gonorrhea', 'chlamydia'],
                                text: 'Request an order for a urinalysis and gonorrhea/chlamydia urine screen. If urethral discharge is present, 2+ white blood cells (WBCs) on urinalysis, leukocyte esterase positive on urinalysis, or recent known STI exposure, treat for potential gonorrhea/chlamydia infection with ceftriaxone and azithromycin. Instruct the Soldier that the condition is contagious and to abstain from intercourse for 1 week after treatment. Notify the supervising privileged provider so that he or she can track. Refer to community health. Return to clinic if symptoms are not improving within 48 hours, development of new symptoms, or worsening symptoms.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Provide screening. if urethral discharge is present, or recent known STI exposure, treat for potential Gonorrheal/Chlamydia infection with ceftriaxone and azithromycin. Instruct the Soldier that the condition is contagious and to abstain from intercourse for 1 week after treatment. Notify provider, Refer to community health. RTC if symptoms are not improving within 48 hours, development of new symptoms or worsening symptoms',
                                    ancillaryFind: [
                                        {
                                            type: 'refer',
                                            modifier: 'community health'
                                        },
                                        {
                                            type: 'lab',
                                            modifier: 'urinalysis'
                                        },
                                        {
                                            type: 'lab',
                                            modifier: 'Gonorrhea'
                                        },
                                        {
                                            type: 'lab',
                                            modifier: 'Chlamydia'
                                        },
                                    ],
                                    medFind: [medList[13], medList[6]],
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "E-3",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Female Pelvic Pain with Intercourse", noteTag: { target: 'hpi', label: 'pelvic pain with intercourse' } },
                    { text: "Pregnant", noteTag: { target: 'hpi', label: 'pregnant' } },
                    { text: "Orthostatic, Fever", noteTag: [{ target: 'hpi', label: 'orthostatic symptoms' }, { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' }] }
                ],
                answerOptions: []
            },
            {
                text: "Draw the following labs",
                type: "action",
                questionOptions: [
                    { text: '\u2640  Pregnancy Test' },
                    { text: 'STD Screen' },
                    { text: 'Urinalysis' },
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Worsening despite treatment", noteTag: { target: 'hpi', label: 'worsening despite treatment' } },
                    { text: "Severe illness", noteTag: { target: 'hpi', label: 'signs of severe illness' } },
                    { text: "Vaginal symptoms", noteTag: { target: 'hpi', label: 'vaginal symptoms' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['Testicular Torsion', 'Hernia', 'Stress Fracture', 'Hip Injury', 'STD'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['Ectopic Pregnancy', 'Syphilis', 'Gonorrhea', 'Chlamydia', 'Pelvic Inflammatory Disease', 'Sepsis'],
                                text: 'All Soldiers will be screened with a pregnancy test (if female), UA, and STI screen. STI screen will consist of a RPR, gonorrhea/chlamydia urine screen, and HIV screen. Pelvic pain with intercourse may be pelvic inflammatory disease. Orthostatic symptoms, fever, and signs of a severe illness can represent a more significant problem. Signs of a severe illness includes abnormal vital signs, appearing pale, sweaty, lethargic, or visually in pain. Failure of initial treatment may be a drug resistant organism. Females with vaginal symptoms to include discharge will be referred to a privileged provider for a pelvic examination.',
                                ancillaryFind: [
                                    {
                                        type: 'lab',
                                        modifier: 'pregnancy test'
                                    },
                                    {
                                        type: 'lab',
                                        modifier: 'gonorrhea/chlamydia urine screen'
                                    },
                                    {
                                        type: 'lab',
                                        modifier: 'HIV screen'
                                    },
                                    {
                                        type: 'lab',
                                        modifier: 'Urinalysis'
                                    }
                                ]
                            }
                        ],
                        disposition: [Disposition[0]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Skin lesion", noteTag: { target: 'pe', findingKey: 'noLesions', abnormalKey: 'lesionSpecify' } },
                    { text: "Rash", noteTag: { target: 'pe', findingKey: 'noRashes', abnormalKey: 'rashSpecify' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['syphilis', 'HSV', 'genital warts', 'chancroid', 'molluscum contagiosum'],
                                text: 'Skin lesions/rash may represent a chancre (syphilis), HSV ulcers, genital warts (HPV), chancroid, or molluscum contagiosum. Further evaluation is necessary to determine the necessary treatment modality (freezing, medication, or referral)'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['gonorrhea', 'chlamydia'],
                                text: 'Request an order for a urinalysis and gonorrhea/chlamydia urine screen. If urethral discharge is present, 2+ WBC on urinalysis, leukocyte esterase positive on urinalysis, or recent known STI exposure, treat for potential gonorrhea/chlamydia infection with ceftriaxone and azithromycin. Instruct the Soldier to abstain from intercourse for one week after treatment due to contagious risk and counsel on safe sex practices and risks of high risk sexual behavior. Notify the supervising privileged provider so that he or she can track. Refer to community health. Return to clinic if symptoms are not improving within 48 hours, development of new symptoms, or worsening symptoms.',
                                assocMcp: {
                                    type: 'mcp',
                                    // updated empiric treatment guideline if unknown GC/CT - ceftriaxone 500mg IM x 1 in clinic + doxycycline 100mg PO BID x 7 days.
                                    text: '*NOTE: updated empiric treatment for GC/CT involves ceftriaxone with doxycycline in place of azithromycin* Counsel on avoidance of sexual contact till diagnosis has been confirmed/ruled-out, safe sex practices, and risks of high risk sexual behavior. STD Screen. Provide treatment with ceftriaxone and arithromycin if positive or symptomatic. Notify provider. Refer to community health. RTC if worsening symptoms, new symptoms arise, or not improving within 2 days ',
                                    ancillaryFind: [
                                        {
                                            type: 'lab',
                                            modifier: 'gonorrhea/chlamydia urine screen'
                                        },
                                        {
                                            type: 'lab',
                                            modifier: 'HIV screen'
                                        },
                                        {
                                            type: 'lab',
                                            modifier: 'Urinalysis'
                                        },
                                        {
                                            type: 'refer',
                                            modifier: 'Community Health'
                                        }
                                    ],
                                    medFind: [medList[13], medList[6], medList[16]]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "E-4",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Inability to void x 12 hours", noteTag: { target: 'hpi', label: 'inability to void x 12 hours' } },
                    { text: "Fever", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "Cola Colored Urine", noteTag: { target: 'hpi', label: 'cola-colored urine' } },
                    { text: "Blood or Clots in Urine", noteTag: { target: 'hpi', label: 'blood or clots in urine' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Worsening despite treatment", noteTag: { target: 'hpi', label: 'worsening despite treatment' } },
                    { text: "Severe illness", noteTag: { target: 'hpi', label: 'signs of severe illness' } },
                    { text: "Vaginal symptoms", noteTag: { target: 'hpi', label: 'vaginal symptoms' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['urinary obstruction', 'benign prostatic hypertrophy', 'UTI', 'STI'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems. Inability to void can represent an obstruction of the ureter. Do to the risks to the kidneys, it is a medical emergency.'
                            }
                        ],
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: "Urinalysis, \u2640 Pregnancy Test",
                                planOrders: { lab: ['urinalysis', 'pregnancy test'] }
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        disposition: [],
                        next: [2, 3],
                        selectAll: false
                    }
                ]
            },
            {
                text: 'Draw the following labs if applicable',
                type: 'action',
                questionOptions: [
                    { text: 'Urinalysis' },
                    { text: '\u2640 Pregnancy Test' },
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Pregnant", noteTag: { target: 'hpi', label: 'pregnant' } },
                    { text: "Male > 40 yrs old", noteTag: { target: 'hpi', label: 'male over 40 years old' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['benign prostatic hyperplasia'],
                                text: 'A man’s prostate can become enlarged later in life resulting in urinary symptoms of post-void urine dribbling, a weak stream, or difficulty initiating a urinary stream that requires further evaluation and treatment by a qualified provider.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['pregnancy'],
                                text: 'See algorithm I-2: Refer Soldiers with a positive pregnancy test to the AEM. The Soldier will need to receive initial pregnancy counseling that includes medications and foods to avoid, importance of a daily prenatal vitamin, avoidance of alcohol, pregnancy profile, and referral to obstetrics-gynecology clinic. These services are also sometimes provided by the clinic nurse depending on local protocol'
                            }
                        ],
                        disposition: [Disposition[1]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['gonorrhea', 'chlamydia'],
                                text: 'For Urethral Discharge See Protocol E-3. Check a first morning void urinalysis and gonorrhea/chlamydia urine screen. If indicated, treat for potential gonorrhea/chlamydia infection with ceftriaxone and azithromycin. Instruct the Soldier to abstain from sex due to the contagious risk. Notify the supervising privileged provider. Refer to community health. RTC if symptoms have not improved in 1 week, symptoms worsen, or new symptoms develop.',
                                assocMcp: {
                                    type: 'mcp',
                                    // updated empiric treatment guideline if unknown GC/CT - ceftriaxone 500mg IM x 1 in clinic + doxycycline 100mg PO BID x 7 days.
                                    text: '*NOTE: updated empiric treatment for GC/CT involves ceftriaxone with doxycycline in place of azithromycin* Counsel on avoidance of sexual contact till diagnosis has been confirmed/ruled-out, safe sex practices, and risks of high risk sexual behavior. STD Screen. Provide treatment with ceftriaxone and arithromycin if positive or symptomatic. Notify provider. Refer to community health. RTC if worsening symptoms, new symptoms arise, or not improving within 2 days ',
                                    ancillaryFind: [
                                        {
                                            type: 'lab',
                                            modifier: 'gonorrhea/chlamydia urine screen'
                                        },
                                        {
                                            type: 'lab',
                                            modifier: 'HIV screen'
                                        },
                                        {
                                            type: 'lab',
                                            modifier: 'Urinalysis'
                                        },
                                        {
                                            type: 'refer',
                                            modifier: 'Community Health'
                                        }
                                    ],
                                    medFind: [medList[13], medList[6], medList[16]]
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['UTI'],
                                text: 'UTI : See Protocol E-1. OTC medication: phenazopyridine as needed for pain. Antibiotics: trimethoprim/sulfamethoxazole is the first line agent. Nitrofurantoin is the second line agent. Return to clinic in 24 hours if symptoms are not improving, worsening symptoms, or developing new symptoms.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'drink 8+ glasses of water/day. Phenazopyridine as needed. Counsel on it changing urine orange and potential to dye contacts. First line agent: trimethoprim/sulfamethoxazole. if the MTF antibiotic resistance is greater than 20% or patient has sulfa allergy, use second line agent. Second line agent: nitrofurantoin, if the patient reports an allergy to nitrofurantoin. refer to AEM. Return to clinic if symptoms not improving within 24 hours, development of new symptoms, worsening symptoms ',
                                    medFind: [medList[35], medList[42], medList[31]]
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['urinary incontinence', 'stress incontinence'],
                                text: 'If leaking urine during episodes of increased intra-abdominal pressure (sneezing, coughing, laughing, jumping), it is stress incontinence. Instruct the Soldier on performing Kegel exercises at home. Contact the clinic if not improving and would like a referral. Return for worsening or development of new symptoms.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'if leaking urine when coughing, sneeing, jumping, counsel patient on home exercises. RTC if worsening symptoms, new symptoms arise, or not improved within stated timeframe'
                                }
                            }
                        ],
                        disposition: [{ ...Disposition[2], screenRefs: [{ id: 'E-3', label: 'STI' }, { id: 'E-1', label: 'Painful Urination' }] }],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "F-1",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Abnormal Vital Signs", noteTag: { target: 'hpi', label: 'abnormal vital signs' } },
                    { text: "Irregular Pulse", noteTag: { target: 'pe', findingKey: 'regularRhythm', abnormalKey: 'irregularRhythm' } },
                    { text: "Witnessed or H/O Seizure", noteTag: { target: 'hpi', label: 'witnessed or history of seizure' } },
                    { text: "Severe Headache", noteTag: { target: 'hpi', label: 'severe headache' } },
                    { text: "Heat Injury", noteTag: { target: 'hpi', label: 'heat injury' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Suspect drugs/alcohol", noteTag: { target: 'hpi', label: 'suspected drug or alcohol use' } },
                    { text: "Altered mental status", noteTag: { target: 'pe', findingKey: 'aoX4', abnormalKey: 'confused' } },
                    { text: "Unstable gait", noteTag: { target: 'pe', findingKey: 'normalGait', abnormalKey: 'ataxicGait' } },
                    { text: "Diabetic", noteTag: { target: 'hpi', label: 'diabetic' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['Orthostatic Hypotension', 'Intracranial Bleed', 'Seizure', 'hypo/hyperglycemia'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems. Take orthostatic blood pressure. Severe headache associated with trauma can represent an intracranial bleed. Heat injuries can be life-threatening and require prompt action. Soldier acting abnormal or intoxicated, with abnormal pupils, an unsteady gait, loss of coordination, slurred speech, or appearing unkempt should be referred for further evaluation. Hypo/hyperglycemia can also result in altered mental status and progress to a coma.',
                                ancillaryFind: [
                                    { type: 'protocol', modifier: 'if hypotensive: start IVG' },
                                    { type: 'protocol', modifier: 'if irregular pulse: EKG' },
                                    { type: 'protocol', modifier: 'if heat exposure: cool' }
                                ]
                            }
                        ],
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: "Hypotensive - start IVF. Irregular pulse - EKG. Heat exposure - Cool",
                                planInstructions: ['IV fluids started if hypotensive', 'EKG obtained for irregular pulse', 'active cooling started for heat exposure']
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Vertigo", noteTag: { target: 'hpi', label: 'vertigo' } },
                    { text: "Appears anxious", noteTag: { target: 'pe', findingKey: 'appropriateMood', abnormalKey: 'anxious' } },
                    { text: "Prevent normal duties", noteTag: { target: 'hpi', label: 'symptoms prevent normal duties' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['anxiety', 'vertigo'],
                                text: 'Anxiety with hyperventilation can result in dizziness. Soldiers with vertigo will require further evaluation and medications for treatment.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['reflex syncope'],
                                text: 'Common reflex syncope situations include prolonged standing in formation, seeing/ giving blood, or especially stressful situation. Have the Soldier lay down in a comfortable position and elevate the legs, if possible. Continue to monitor the Soldier for 30 minutes after the symptoms have resolved. Reassure the Soldier that it is a common and benign condition. Instruct the Soldier to increase water and salt intake, watch for the prodromal signs (lightheaded, flushing/ feeling of warmth, sweating, tunnel vision/ changes in vision progressing to blindness, nausea, appearing pale), and actions to take when the symptoms start. Laying down with the legs raised or sitting when not able to lay down, clenching the fist, or leg pumping (crossing and flexing legs) or some ways that can help relieve symptoms.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Reflex syncope situation/symptoms before incident, have the patient lay down wth legs uncrossed and elevated until symptoms resolve. Observe the patient for 30 minutes after symptoms resolved to make sure that the symptoms do not return. Counsel the patient to increase electrolyte intake. Counsel the patient on situations that increase risk of reoccurrence, symptoms to watch for, and early interventions to take. RTC if worsening symptoms, new symptoms arise, or recurrence of incident.',
                                    specLim: ['No driving x 72 hours']
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "F-2",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Sudden Onset, Severe", noteTag: { target: 'hpi', label: 'sudden onset, severe' } },
                    { text: "Focal Neurologic Signs", noteTag: { target: 'pe', findingKey: 'cnIiXiiGrosslyIntact', abnormalKey: 'cnDeficitSpecify' } },
                    { text: "Blown pupil", noteTag: { target: 'pe', findingKey: 'perrl', abnormalKey: 'dilatedPupil' } },
                    { text: "Severe Hypertension", noteTag: { target: 'hpi', label: 'severe hypertension' } },
                    { text: "Fever", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "Vision Change/Loss", noteTag: { target: 'hpi', label: 'vision change or loss' } }
                ],
                answerOptions: []
            },
            {
                text: "Perform the following exam:",
                type: "action",
                questionOptions: [
                    { text: "pupil exam" },
                ],
                answerOptions: []
            },
            {
                text: "Draw the following if applicable:",
                type: "action",
                questionOptions: [
                    { text: " \u2640 Pregnancy Screen/Test" },
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Hypertension > 220/110", noteTag: { target: 'hpi', label: 'hypertension > 220/110' } },
                    { text: "Abnormal pupils", noteTag: { target: 'hpi', label: 'abnormal pupils' } },
                    { text: "sudden worst headache", noteTag: { target: 'hpi', label: 'sudden worst headache of life' } },
                    { text: "fever", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "inability to touch chin to chest", noteTag: { target: 'pe', findingKey: 'supple', abnormalKey: 'meningismus' } },
                    { text: "altered mental status", noteTag: { target: 'pe', findingKey: 'aoX4', abnormalKey: 'confused' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: 'Hypertension - dark quiet room',
                                planInstructions: ['rested in a dark, quiet room for elevated blood pressure']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.',

                            },
                            {
                                type: 'dmp',
                                ddx: ['hypertensive emergency', 'hypertensive urgency', 'increased intracranial pressure', 'intracranial hemorrhage', 'meningitis'],
                                text: 'Severe hypertension is a blood pressure over 220 systolic or 110 diastolic. When a Soldier has severe hypertension, have them lay down in a quiet, dark room until able to transport them to a higher level of care. A blown pupil can be a sign of increased intracranial pressure. Sudden worst headache of the Soldier’s life and focal neurological sign can be a sign of an intracranial hemorrhage. Fever and inability to touch the chin the chest are signs of meningitis. Altered mental status can be a sign of a more significant problem. If there is some question as to whether or not the Soldier is confused, ask him simple questions such as his name, day of the week, the year, where he is now, or who is the President of the United States?',
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 4,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "nausea", noteTag: { target: 'hpi', label: 'nausea' } },
                    { text: "high blood pressure", noteTag: { target: 'hpi', label: 'high blood pressure' } },
                    { text: "Failing initial treatment", noteTag: { target: 'hpi', label: 'failing initial treatment' } },
                    { text: "change from usual headache", noteTag: { target: 'hpi', label: 'change from usual headache' } },
                    { text: "pregnant", noteTag: { target: 'hpi', label: 'pregnant' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['migraine', 'increased intracranial pressure', 'hypertension', 'secondary headache', 'pre-eclampsia'],
                                text: 'Nausea is a common symptom with a migraine headache but can also be a sign of increased intracranial pressure. Nausea requires a further evaluation to determine the most likely cause. Uncontrolled high blood pressure can result in a headache and requires additional treatment. Headaches that have failed initial treatment need to be evaluated for secondary causes and a different medication regiment. A change from a Soldier’s usual headache can represent a more significant underlying medical problem or new cause of the headache. Pregnancy limits the medications that can be used, and headache in pregnancy could represent pre-eclampsia if over 20 weeks pregnant.',
                                ancillaryFind: [
                                    {
                                        type: 'lab',
                                        modifier: '\u2640 Pregnancy Test'
                                    }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [
                            {
                                ...Disposition[2],
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'mcp',
                                ddx: ['migraine headache', 'tension headache', 'caffeine withdrawal'],
                                text: 'Provide the Soldier with ibuprofen, naproxen, or ketorolac as needed for his or her headache. Return to clinic if confusion, vision problems, nausea, or fever develop, if the pain is so severe that performance of normal duties is impossible, or the headache lasts over 24 hours. May provide physical activity modification for one day, if necessary.',
                                medFind: [medList[23], medList[30], medList[24]],
                                specLim: ['May wear Sunglasses Indoors', 'Limit loud noises', 'Walk at own pace/distance', 'No running, rucking, jumping']
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "F-3",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Sudden Onset, Severe", noteTag: { target: 'hpi', label: 'sudden onset, severe' } },
                    { text: "Focal Neurologic Signs", noteTag: { target: 'pe', findingKey: 'cnIiXiiGrosslyIntact', abnormalKey: 'cnDeficitSpecify' } },
                    { text: "Blown pupil", noteTag: { target: 'pe', findingKey: 'perrl', abnormalKey: 'dilatedPupil' } },
                    { text: "Severe Hypertension", noteTag: { target: 'hpi', label: 'severe hypertension' } },
                    { text: "Fever", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "Vision Change/Loss", noteTag: { target: 'hpi', label: 'vision change or loss' } }
                ],
                answerOptions: []
            },
            {
                text: "Draw the following labs",
                type: "action",
                questionOptions: [
                    { text: "Finger stick glucose" },
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "red flags" },
                    { text: "back pain", noteTag: { target: 'hpi', label: 'back pain' } },
                    { text: "severe headache", noteTag: { target: 'hpi', label: 'severe headache' } },
                    { text: "blood glucose < 70", noteTag: { target: 'hpi', label: 'blood glucose < 70' } },
                    { text: "Diabetes / insulin", noteTag: { target: 'hpi', label: 'diabetes or insulin use' } },
                    { text: "tick exposure", noteTag: { target: 'hpi', label: 'tick exposure' } },
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: 'Glucose < 70 provide sugar/food if available',
                                planInstructions: ['oral sugar or food given for blood glucose under 70']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems',

                            },
                            {
                                type: 'dmp',
                                ddx: ['neuropathy', 'herniated disc', 'intracranial lesion', 'hypoglycemia'],
                                text: 'Localized issue is more likely to have a serious cause then generalized symptoms. Back pain can represent a herniated disc causing nerve compression. Severe headache can represent an intracranial lesion. Insulin use, or history of diabetes can present with symptomatic hypoglycemia. In hypoglycemic Soldiers, sugar or food should be provided if available.',
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: [3, 4],
                        selectAll: false
                    }
                ]
            },
            {
                text: "Draw the following lab if applicable",
                type: "action",
                questionOptions: [
                    {
                        text: '\u2640 Pregnancy Test'
                    }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Fever", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "prevents normal activities", noteTag: { target: 'hpi', label: 'symptoms prevent normal activities' } },
                    { text: "first occurrence of symptoms", noteTag: { target: 'hpi', label: 'first occurrence of symptoms' } },
                    { text: "pregnant", noteTag: { target: 'hpi', label: 'pregnant' } },
                    { text: "depressed", noteTag: { target: 'pe', findingKey: 'appropriateMood', abnormalKey: 'depressedMood' } },
                    { text: "35+ years old", noteTag: { target: 'hpi', label: 'age 35+' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['viral illess', 'depression', 'pregnancy-related pathology'],
                                text: 'Fatigue from an infectious illness can be described as weakness. First occurrence of symptoms or being 35 years old or older may indicate a higher risk for a more serious condition. Depression can also present as weakness.',
                                ancillaryFind: [
                                    {
                                        type: 'lab',
                                        modifier: '\u2640 Pregnancy Test'
                                    }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [
                            {
                                ...Disposition[2],
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['hyperventilation'],
                                text: 'Provide reassurance to the patient. Have the Soldier practice relaxed breathing. If symptoms do not resolve within 10 minutes, refer to AEM. If symptoms resolve, refer to behavioral health if available.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'respiratory rate greater than 14 per minute. Provide reassurance to the patient. Have the Soldier practice relaxed breathing. If symptoms do not resolve within 10 minutes, refer to AEM. If symptoms resolve, refer to behavioral health if available.',
                                    ancillaryFind: [{ type: 'refer', modifier: 'behavioral health' }]
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['viral syndrome'],
                                text: 'Viral syndrome can present as fatigue described as weakness. It is a global feeling often associated with other symptoms and muscle aches. Treat in accordance with related protocol.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Viral Syndrome: ibuprofen as needed for fatigue/body aches. Drink plenty of water. Get plenty of sleep.',
                                    medFind: [medList[23]],
                                    specLim: ['PT training at own pace/ rep/ distance x 3 days']
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['Insomnia', 'fatigue', 'stress', 'other sleep issue'],
                                text: 'Sleep issues can present as fatigue described as weakness. It can be a manifestation of depression or stress among other things. Provide education on sleep hygiene, consider providing diphenhydramine or melatonin nightly for three nights, consider activity modification, discuss stress management, and offer a routine referral to behavioral health asset for counseling and treatment',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'provide sleep hygiene education, recommend self-reflection to find a way to relieve stress, and offer a routine referral to a routine behavioral health asset, if available. Return to clinic if not improving, new symptoms arise, or symptoms are worsening',
                                    medFind: [medList[14]],
                                    ancillaryFind: [{
                                        type: 'refer', modifier: 'behavioral health'
                                    }],
                                    specLim: ['Allow for 8 hours of uninterrupted sleep in 24 hour period']
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "F-4",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Abnormal Vital Signs", noteTag: { target: 'hpi', label: 'abnormal vital signs' } },
                    { text: "Altered Mental Status", noteTag: { target: 'pe', findingKey: 'aoX4', abnormalKey: 'confused' } },
                    { text: "Focal Neurological Deficit", noteTag: { target: 'pe', findingKey: 'cnIiXiiGrosslyIntact', abnormalKey: 'cnDeficitSpecify' } },
                    { text: "Recent Trauma", noteTag: { target: 'hpi', label: 'recent trauma' } }
                ],
                answerOptions: []
            },
            {
                text: "Finger Stick Glucose",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Unable to touch chin to chest", noteTag: { target: 'pe', findingKey: 'supple', abnormalKey: 'meningismus' } },
                    { text: "Hypoglycemia", noteTag: { target: 'hpi', label: 'hypoglycemia' } },
                    { text: "H/O Alcoholism", noteTag: { target: 'hpi', label: 'history of alcoholism' } },
                    { text: "H/O narcotics", noteTag: { target: 'hpi', label: 'history of narcotic use' } },
                    { text: "H/O seizures", noteTag: { target: 'hpi', label: 'history of seizures' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], modifier: 'Glucose < 70 - provide glucose. SpO2 < 90% - start oxygen. H/O alcohol - give thiamine. H/O narcotics - give naloxone', planInstructions: ['glucose given for blood glucose under 70', 'oxygen started for SpO2 under 90 percent', 'thiamine given with a history of alcohol use', 'naloxone given with a history of narcotic use'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['shock', 'hypoglycemia', 'intracranial pathology', 'alcohol use', 'drug use', 'seizure'],
                                text: 'Abnormal vital signs may represent a more significant condition to include shock. Soldiers with an altered mental status should have their finger stick blood sugar checked. Hypoglycemia can cause an altered mental status. Focal neurological deficits and a recent trauma suggest intracranial pathology. Alcohol, narcotics, and other drugs can cause confusion through intoxication or withdrawal. Seizures can cause confusion even if the rhythmic jerking movements are not presenting in the Soldier.',
                                ancillaryFind: [
                                    { type: 'lab', modifier: 'finger stick glucose' },
                                    { type: 'lab', modifier: 'blood alcohol level' },
                                    { type: 'med', modifier: 'H/O alcohol - thiamine' },
                                    { type: 'med', modifier: 'H/O narcotics - naloxone' },
                                    { type: 'med', modifier: 'Glucose < 70 - glucose' },
                                    { type: 'protocol', modifier: 'SpO2 < 90% - oxygen' },
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: [3, 4],
                        selectAll: false
                    }
                ]
            },
            {
                text: 'draw the following labs',
                type: "action",
                questionOptions: [{ text: 'blood alcohol' }, { text: 'urine drug screen (UDS)' }],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Sudden onset", noteTag: { target: 'hpi', label: 'sudden onset' } },
                    { text: "Heat exposure", noteTag: { target: 'hpi', label: 'heat exposure' } },
                    { text: "Positive urine drug screen", noteTag: { target: 'hpi', label: 'positive urine drug screen' } },
                    { text: "Positive blood alcohol", noteTag: { target: 'hpi', label: 'positive blood alcohol' } },
                    { text: "Medication changes", noteTag: { target: 'hpi', label: 'recent medication changes' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[1], modifier: 'Check rectal temp if heat exposure concern', planInstructions: ['rectal temperature checked for heat exposure concern'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['heat injury', 'heat exhaustion', 'heat stroke', 'substance exposure', 'substance withdrawal'],
                                text: 'Sudden onset of symptoms is more concerning. Heat exhaustion, heat injury, and heat stroke can be associated with drowsiness or confusion. If a heat exposure is of concern, then a rectal temperature must be checked. Alternative methods of checking the temperature can be inaccurate. Alcohol, drug, or medication exposure or withdrawal can cause drowsiness. Some medications that can cause drowsiness include antihistamines, sleep medications, muscle relaxants, analgesics, and psychiatric medications.',
                                ancillaryFind: [{ type: 'protocol', modifier: 'rectal temp' }]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If drowsiness or confusion is not from a condition below, refer to AEM.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['viral syndrome'],
                                text: 'Viral syndrome can present as fatigue described as drowsiness. It is a global feeling often associated with other symptoms and muscle aches. Treat with ibuprofen as needed for fatigue/body aches. Treat other symptoms in accordance with the corresponding minor-care protocol.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'ibuprofen as needed for fatiguerbody aches. Drink plenty of water. Get plenty of sleep. Screen other symptoms as needed. Return to clinic if not improving, new symptoms arise, or symptoms are worsening',
                                    medFind: [medList[23]],
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['sleep problems'],
                                text: 'Sleep issues can present as fatigue described as weakness. It can be a manifestation of depression or stress among other things. Provide education on sleep hygiene, consider providing diphenhydramine or melatonin nightly for three nights, consider activity modification, discuss stress management, and offer a routine referral to behavioral health asset for counseling and treatment.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'provide sleep hygiene education, consider providing melatonin or activity modification, recommend self-reflection to find a way to relieve stress. and offer a routine referral to a behavioral health asset. if available. Return to clinic if not improving. new symptoms arise, or symptoms are worsening.',
                                    medFind: [medList[14]],
                                    ancillaryFind: [{ type: 'refer', modifier: 'behavioral health' }, { type: 'med', modifier: 'melatonin' }],
                                    specLim: ['Allow for 8 Hours of uninterrupted sleep in any given 24 hour period']
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "F-5",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Homicidal Intent or Attempt", noteTag: { target: 'hpi', label: 'homicidal intent or attempt' } },
                    { text: "Suicide Intent or Attempt", noteTag: { target: 'hpi', label: 'suicidal intent or attempt' } },
                    { text: "Self-injury", noteTag: { target: 'hpi', label: 'self-injury' } },
                    { text: "Altered Mental Status", noteTag: { target: 'pe', findingKey: 'aoX4', abnormalKey: 'confused' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Positive suicide screening", noteTag: { target: 'hpi', label: 'positive suicide screening' } },
                    { text: "Abnormal vital signs", noteTag: { target: 'hpi', label: 'abnormal vital signs' } },
                    { text: "Severe emotional distress", noteTag: { target: 'hpi', label: 'severe emotional distress' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], modifier: 'inform leadership. Do not leave Soldier alone. Remove means of self-harm', planInstructions: ['leadership informed', 'Soldier not left alone', 'means of self-harm removed'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “provider now.” These can be signs of significant underlying medical or serious behavioral health problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['suicidal ideation', 'homicidal ideation', 'depression', 'anxiety'],
                                text: 'Ask the following questions: In the past month, have you wished you were dead or wished you could go to sleep and not wake up? Have you had any thoughts about killing yourself? If YES to the second question, ask: Have you thought of how you might do this? Have you started to work out or have worked out the details of how to kill yourself? Do you have any intention of acting on these thoughts of killing yourself? Remain calm. Express concern and do not be dismissive. Do not be judgmental or argumentative. If YES to questions about suicidality, do not leave the Soldier alone. Remove means of self-harm. Do not leave the Soldier waiting alone for a long time in a busy waiting room, as this may increase the Soldier’s distress. Be aware that abnormal vital signs and/or anxiety or depression symptoms may represent an underlying medical issue'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: [2, 3, 4],
                        selectAll: false
                    }
                ]
            },
            {
                text: "Complete GAD-7 Anxiety Screening",
                type: "action",
                screenerConfig: GAD7,
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Complete Depression Screening (PHQ-2)",
                type: "action",
                screenerConfig: PHQ2,
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Positive depression screening", noteTag: { target: 'hpi', label: 'positive depression screening' } },
                    { text: "Difficulty adjusting to injury or pain", noteTag: { target: 'hpi', label: 'difficulty adjusting to injury or pain' } },
                    { text: "Escorted due to safety concerns", noteTag: { target: 'hpi', label: 'escorted due to safety concerns' } },
                    { text: "Positive blood alcohol", noteTag: { target: 'hpi', label: 'positive blood alcohol' } },
                    { text: "Other indications of depression/anxiety" }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[1], modifier: 'Obtain list of all medications and amount taken. Ask if currently receiving BH services', planInstructions: ['medication list and amounts taken obtained', 'current behavioral health engagement asked'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['depression', 'anxiety', 'emotional distress', 'suicidal gesture'],
                                text: 'Ask the following questions for a depression screen: Over the past 2 weeks, have you often been bothered by feeling down, depressed, or hopeless? Over the past 2 weeks, have you often been bothered by having littler interest or pleasure in doing things? In addition to other situational, mental health, or medical causes, emotional distress may accompany injury and/or chronic pain and may merit a referral to behavioral health services. Ask Soldier how he or she is coping with the injury and/or pain. Other indicators of emotional distress may include disheveled appearance or poor hygiene, reported change in work performance, and risk-taking behavior. Obtain a list of all medications and the amounts taken to provide to the AEM. Taking significantly more of a medication than the prescribed amount may represent a suicidal gesture and should be inquired about if reported. If the Soldier was accompanied to the screening area by an escort, it may be due to high risk behavior or safety concerns. Inquire as to reason for escort, asking escort if necessary.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['mild mood symptoms'],
                                text: 'Soldiers that are experiencing mood symptoms that are mild in nature and not associated with other symptoms or impairment should be offered assistance. As always, remain calm, express concern for the Soldier, and do not be judgmental or argumentative. Educate the Soldier on the many resources that are available in your area, to include: Behavioral Health, Chaplaincy, Army Community Services, Chain of Command, Military and Family Life Consultants, Military OneSource, and Army Wellness Center. Offer to walk the Soldier to the resource that they prefer. Do not allow the Soldier to leave the screening area until they have been cleared by the supervising medic.',
                                specLim: ['Escort to Behavioral Health or Emergency Room if indicated']
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "F-6",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Deteriorating Level of Consciousness", noteTag: { target: 'hpi', label: 'deteriorating level of consciousness' } },
                    { text: "Double Vision", noteTag: { target: 'pe', findingKey: 'eomi', abnormalKey: 'diplopia' } },
                    { text: "Increased Restlessness, combative or agitated behavior", noteTag: { target: 'hpi', label: 'increased restlessness, combative or agitated behavior' } },
                    { text: "Repeat vomiting", noteTag: { target: 'hpi', label: 'repeated vomiting' } },
                    { text: "Positive result from structural brain injury detection device (if available)", noteTag: { target: 'hpi', label: 'positive structural brain injury detection device' } },
                    { text: "Seizure", noteTag: { target: 'hpi', label: 'seizure' } },
                    { text: "Weakness or tingling in arms or legs", noteTag: { target: 'hpi', label: 'weakness or tingling in the arms or legs' } },
                    { text: "Severe or worsening headache", noteTag: { target: 'hpi', label: 'severe or worsening headache' } },
                    { text: "Abnormal Neuro Exam", noteTag: { target: 'hpi', label: 'abnormal neurologic exam' } },
                    { text: "Battle sign, Raccoon eyes", noteTag: { target: 'hpi', label: 'Battle sign and raccoon eyes' } },
                    { text: "Suspected skull fracture", noteTag: { target: 'hpi', label: 'suspected skull fracture' } },
                    { text: "Anticoagulant use", noteTag: { target: 'hpi', label: 'anticoagulant use' } }
                ],
                answerOptions: []
            },
            {
                text: "MACE 2 Exam",
                type: "action",
                questionOptions: [],
                answerOptions: [],
                screenerConfig: MACE2
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Amnesia 30+ min before event", noteTag: { target: 'hpi', label: 'amnesia 30+ minutes before event' } },
                    { text: "Neurological deficit", noteTag: { target: 'pe', findingKey: 'cnIiXiiGrosslyIntact', abnormalKey: 'cnDeficitSpecify' } },
                    { text: "High impact head injury", noteTag: { target: 'hpi', label: 'high-impact head injury' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any red flag, immediately disposition the Soldier as “Provider Now” as these can be signs of medical emergencies.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['concussion'],
                                text: 'All Soldiers with a possible mTBI should be screened using the Military Acute Concussion Evaluation, version 2 (MACE 2) exam and results should be documented on the Soldier’s medical record. The MACE 2 assesses for red flags and the five predominate concussion sub-types (vestibular, oculomotor, headache/migraine, anxiety/mood, and cognitive). Presence of the following observable signs are suggestive of a concussion and prompt thorough evaluation: (1) lying motionless on the ground, (2) slow to get up after a direct or indirect blow to the head, (3) disorientation, confusion or inability to respond appropriately to questions, (4) blank or vacant look, (5) balance difficulties, stumbling, or slow labored movements, and (6) facial injury after head trauma. A positive initial screening on the MACE 2 indicates a concussive injury and often presents as alteration of consciousness (seeing stars, dazed, confused), loss of consciousness, or amnesia (trouble remembering the event). Positive screening with the following are recommended for a CT scan of the head: deteriorating level of consciousness, double vision, increased restlessness, combative or agitated behavior, severe or worsening headache, mental status (GCS<15), suspected skull fracture, sign of basilar skull fracture (hemotympanum, raccoon eyes, Battle sign, oto-/rhinorrhea), 2+ episodes of vomiting, amnesia for 30+ minutes before incident, neurologic deficit, seizure, severe incident (hit by motor vehicle, ejection from vehicle, fall >3 feet/ >5 stairs), or on an anticoagulant. The MACE 2 encompasses the following key areas: (1) concussion screening, (2) history questions (related to anxiety, migraine, and cervicogenic assessment), and (3) neurological, cognitive, and vestibular/oculomotor assessments. The neurological assessment includes speech fluency, word finding, single leg stance, tandem gait, pronator strength and eye tracking. The cognitive section includes scored evaluations of orientation and immediate and delayed recall. The vestibular/ocular-motor screening (VOMS) is a symptom-provoking exam that is necessary to detect patients at risk for delayed recovery due to oculomotor and vestibular deficits. Symptoms assessed are headache, dizziness, nausea, and fogginess.',
                                ancillaryFind: [{ type: 'protocol', modifier: 'MACE 2 exam' }]
                            }
                        ],
                        disposition: [Disposition[0]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "MACE < 26", noteTag: { target: 'hpi', label: 'MACE 2 score < 26' } },
                    { text: "Nausea, dizziness", noteTag: { target: 'hpi', label: 'nausea and dizziness' } },
                    { text: "Headache", noteTag: { target: 'hpi', label: 'headache' } },
                    { text: "Memory, concentration problem", noteTag: { target: 'hpi', label: 'memory or concentration problems' } },
                    { text: "Balance/ visual problem", noteTag: { target: 'hpi', label: 'balance or visual problems' } },
                    { text: "Ringing in the ears", noteTag: { target: 'hpi', label: 'tinnitus' } },
                    { text: "Altered or loss of consciousness", noteTag: { target: 'hpi', label: 'altered or loss of consciousness' } },
                    { text: "H/O TBIs", noteTag: { target: 'hpi', label: 'history of TBIs' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['concussion', 'mTBI'],
                                text: 'A MACE 2 cognitive score less than or equal to 25, any abnormality on the neurological exam, any abnormality on the VOMS exam, presence of one or more symptoms, observed loss or alteration of consciousness, or a history of TBIs require additional evaluation and treatment'
                            }
                        ],
                        disposition: [Disposition[1]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['mTBI'],
                                text: 'MACE 2 screening that does not identify a concussion (screens negative) can be managed with reviewing the Acute Concussion Educational Brochure with Soldier, a mandatory 24 hour rest period followed by a re-evaluation after the 24 hour rest period prior to the Soldier returning to duty. Re-evaluation should include exertional testing if the Soldier is still asymptomatic. Exertional testing increases the cardiac output (blood pressure and heart rate) which can worsen symptoms by increasing swelling if present. Return to the clinic if symptoms worsen or new symptoms develop. More information is available at https://dvbic.dcoe.mil. Concussion treatment is guided by the results of the symptom cluster assessment generated by the MACE 2. A MACE 2 screening that identifies a concussion (screens positive) should prompt a minimum of 24-hour rest, with follow-up every 24 to 48 hours up to seven days. Additionally, concussions should be managed by initiation of the concussion management tool (CMT) and progressive return to activity (PRA) by a medical provider or other trained medical staff member. Results from the MACE 2 align to specific treatment protocols embedded within the CMT. Rapidly addressing vestibular and oculomotor deficits identified by the MACE 2 and daily evaluation of progress with the PRA will lead to faster recovery.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'All positive MACE 2 screens should be referred to the AEM or Provider for further evaluation. Negative MACE 2: 24 hour rest period, review Acute Concussion Educational Brochure with patient. and counsel Soldier to return after 24 hour rest for re-evaluation If no symptoms. perform exertional testing. Return to Clinic if worsening symptoms, new symptoms. More information is available at https://dvbic.dcoe.mil. See MACE 2 card, CMT, and PRA resources',
                                    specLim: ['Use the Concussion Management Tool (CMT) and associated Progressive Return to Activity (PRA) for specific management. A minimum of 24 hour rest, defined as:', '1. Rest with extremely limited cognitive activity', '2. Limit physical activities to those of daily living and extremely light leisure activity', '3. Avoid working, exercising, playing video games, studying, or driving', '4. Avoid any potentially concussive events', '5. Avoid caffeine and alcohol', 'Reassess using the MACE 2 after 24 hours rest']

                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "G-1",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Suicide Ideation", noteTag: { target: 'hpi', label: 'suicidal ideation' } },
                    { text: "Homicide Ideation", noteTag: { target: 'hpi', label: 'homicidal ideation' } },
                    { text: "Shortness of Breath", noteTag: { target: 'hpi', label: 'shortness of breath' } },
                    { text: "Stiff Neck", noteTag: { target: 'hpi', label: 'stiff neck' } },
                    { text: "Melena", noteTag: { target: 'hpi', label: 'melena' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Depression", noteTag: { target: 'pe', findingKey: 'appropriateMood', abnormalKey: 'depressedMood' } },
                    { text: "Loss of libido", noteTag: { target: 'hpi', label: 'loss of libido' } },
                    { text: "Weight change", noteTag: { target: 'hpi', label: 'weight change' } },
                    { text: "Menorrhagia, Anemia > 3 weeks", noteTag: { target: 'hpi', label: 'menorrhagia with anemia > 3 weeks' } },
                    { text: "Snoring", noteTag: { target: 'hpi', label: 'snoring' } },
                    { text: "UPSTF", noteTag: { target: 'hpi', label: 'USPSTF screening indicated' } },
                    { text: "Screen/PHA out of date", noteTag: { target: 'hpi', label: 'screening/PHA out of date' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of medical emergencies.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['depression', 'adrenal or pituitary issue', 'hypo/hyperthyroidism', 'anemia', 'sleep apnea'],
                                text: 'While fatigue is often not caused by a specific disease, it may be a presenting symptom of a potentially serious condition. Depression may only present as fatigue. Decreased libido could be a sign of an adrenal/pituitary issue. Weight change could represent hypo/hyperthyroidism. Menorrhagia often results in anemia. Snoring can be a sign of sleep apnea. USPSTF Screening/PHA is to look at age appropriate cancer and cardiovascular screening. Infections, inflammation, liver/kidney disease, and medication/drug use can also cause fatigue.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Cold, Sore throat Sx", noteTag: { target: 'hpi', label: 'cold or sore throat symptoms' } },
                    { text: "Rectal bleeding", noteTag: { target: 'hpi', label: 'rectal bleeding' } },
                    { text: "Other symptoms" }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                type: "OTHER",
                                text: "Screen bleeding, cold, sore throat, other symptoms if present",
                                screenRefs: [{ id: 'C-4', label: 'Rectal Bleeding' }, { id: 'A-3', label: 'Cold Symptoms' }, { id: 'A-1', label: 'Sore Throat' }]
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier has other specific complaints or symptoms, the Soldier should be evaluated for that complaint. Otherwise, the minor-care protocol is appropriate.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['fatigue'],
                                text: 'Advise the Soldier that vitamins are rarely helpful, that “pep pills” do not work (the rebound usually makes the problem worse), and that tranquilizers generally intensify fatigue. Taking a vacation, if possible, or undertaking new activities are often helpful. Helpful Actions Include: Identifying potential sources of the fatigue such as work stress, marital discord, lack of rest or sleep (either quantity or quality of sleep), or a poor/not well balanced diet. Provide information on proper sleep hygiene and refer to sleep hygiene course if locally available. If not a suicidal risk (which would require immediate referral) suggest various available options for counseling, including behavioral health, Army community services, and the chaplain. Work on the problem rather than on the symptom. Seek medical assistance if symptoms worsen, other symptoms develop, fatigue makes normal activities difficult, difficulty staying awake while driving, or not improved within one week.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['sleep problem'],
                                text: 'Sleep issues can present as fatigue described as weakness. It can be a manifestation of depression or stress among other things. Provide education on sleep hygiene, consider providing diphenhydramine or melatonin nightly for three nights, consider activity modification, discuss stress management, and offer a routine referral to behavioral health asset for counseling and treatment.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: '',
                                    medFind: [medList[14]],
                                    ancillaryFind: [{ type: 'med', modifier: 'melatonin' }, { type: 'refer', modifier: 'behavioral health' }],
                                    specLim: ['Allow for 8 hours of uninterrupted sleep with a 24 hour period']
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "G-2",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Heat Injury", noteTag: { target: 'hpi', label: 'heat injury' } },
                    { text: "Stiff Neck", noteTag: { target: 'hpi', label: 'stiff neck' } },
                    { text: "Light sensitivity", noteTag: { target: 'hpi', label: 'photophobia' } },
                    { text: "Pregnant", noteTag: { target: 'hpi', label: 'pregnant' } },
                    { text: "Seizure", noteTag: { target: 'hpi', label: 'seizure' } },
                    { text: "Lightheaded", noteTag: { target: 'hpi', label: 'lightheadedness' } }
                ],
                answerOptions: []
            },
            {
                text: "Red flags?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of medical emergencies.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Abnormal Vitals", noteTag: { target: 'hpi', label: 'abnormal vital signs' } },
                    { text: "HIV positive", noteTag: { target: 'hpi', label: 'HIV positive' } },
                    { text: "Immunosuppression", noteTag: { target: 'hpi', label: 'immunosuppression' } },
                    { text: "Overseas travel within 6 months", noteTag: { target: 'hpi', label: 'overseas travel within 6 months' } },
                    { text: "Tick, mosquito bite", noteTag: { target: 'hpi', label: 'tick or mosquito bite' } },
                    { text: "Malaria area", noteTag: { target: 'hpi', label: 'travel to malaria-endemic area' } },
                    { text: "Animal exposure", noteTag: { target: 'hpi', label: 'animal exposure' } },
                    { text: "IV drug use", noteTag: { target: 'hpi', label: 'IV drug use' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['HIV', 'bacterial infection', 'zoonotic infection', 'malaria', 'endocarditis'],
                                text: 'If the Soldier’s temperature is greater than 100.4°F, has symptoms for more than 48 hours, HIV infection, or immunosuppression, then there is a greater risk of the fever being caused by a bacterial infection. Overseas travel, tick or mosquito bite, animal exposure, and malaria endemic area, increase the risk of a zoonotic or malaria infection. IV drug use increases the risk of endocarditis.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Cold, Sore throat Sx", noteTag: { target: 'hpi', label: 'cold or sore throat symptoms' } },
                    { text: "Ear pain", noteTag: { target: 'hpi', label: 'ear pain' } },
                    { text: "Diarrhea", noteTag: { target: 'hpi', label: 'diarrhea' } },
                    { text: "Pain with urination", noteTag: { target: 'hpi', label: 'dysuria' } },
                    { text: "Other symptoms" }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                type: "OTHER",
                                text: "Screen other symptoms algorithm",
                                screenRefs: [{ id: 'A-3', label: 'Cold Symptoms' }, { id: 'A-1', label: 'Sore Throat' }, { id: 'A-2', label: 'Ear Pain' }, { id: 'C-2', label: 'Diarrhea' }, { id: 'E-1', label: 'Painful Urination' }]
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Before assuming the Soldier has isolated fever/chills, be sure to ask him/her specifically about other symptoms such as upper respiratory infection symptoms, cough, sore throat, ear pain, diarrhea, dysuria, rash, and muscle aches. If no associated symptoms can be identified, over half of Soldiers’ fever will resolve on its own without an underlying issue being identified.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Instruct the Soldier to stay well hydrated and get plenty of rest. He or she should drink fluids to keep their urine mostly clear and obtain at least eight hours of rest per day. Take acetaminophen as needed for temperature above 98.4°F (No more than eight tablets within 24 hours. No other medications with acetaminophen in them. No alcohol.) Soldier is contagious while he or she has an elevated temperature. He or she should avoid contact with healthy Soldiers as much as possible. If in training, refer to local SOP. Soldier may need to be placed in quarters. Return for medical assistance if symptoms do not improve with acetaminophen, other symptoms develop, or a fever develops (T > 100.4).',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'OTC Medication: acetaminophen as needed for elevated temperature (No other medications with acetaminophen. No alcohol.), ibuprofen as needed for malaise. Stay hydrated by drinking fluids to keep your urine mostly clear. Get plenty of rest. Return if red flags, new symptoms. lasts longer than 48 hours, or fever not controlled with acetaminophen',
                                    medFind: [medList[0], medList[23]],
                                    specLim: ['For a Fever: Consider Quarters x 24-48 hours (must discuss with supervising privileged provider)']
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "H-1",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Fixed, Abnormal Pupil", noteTag: { target: 'pe', findingKey: 'perrl', abnormalKey: 'fixedPupil' } },
                    { text: "Visual Acuity Change", noteTag: { target: 'pe', findingKey: 'visualAcuityIntactBilaterally', abnormalKey: 'decreasedAcuityBl' } },
                    { text: "Observed Foreign Body", noteTag: { target: 'hpi', label: 'observed ocular foreign body' } },
                    { text: "Penetration, Rupture", noteTag: { target: 'hpi', label: 'globe penetration or rupture' } },
                    { text: "Chemical Exposure", noteTag: { target: 'hpi', label: 'chemical exposure' } },
                    { text: "Fluid Level over Iris, Pupil", noteTag: { target: 'hpi', label: 'fluid level over iris or pupil' } }
                ],
                answerOptions: []
            },
            {
                text: "Eye exam / Fluorescein. *Do not perform fluorescein exam if there is concern for an open globe or ruptured eye*",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red Flags" },
                    { text: "Fluorescein uptake", noteTag: { target: 'hpi', label: 'fluorescein uptake' } },
                    { text: "Immunosuppression", noteTag: { target: 'hpi', label: 'immunosuppression' } },
                    { text: "Recent eye surgery", noteTag: { target: 'hpi', label: 'recent eye surgery' } },
                    { text: "Associated head trauma", noteTag: { target: 'hpi', label: 'associated head trauma' } },
                    { text: "Double vision", noteTag: { target: 'pe', findingKey: 'eomi', abnormalKey: 'diplopia' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of medical emergencies.'
                            },
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'Perform an eye exam with visual acuity. Do not perform a fluorescein exam if concerned for an open globe. Cover the eye with an unpadded protective fox shield or cup and discuss with the supervising privileged provider if a potential foreign body. A privileged provider order is required to irrigate the eye except when immediate irrigation is required for a chemical exposure. A white or red layered fluid level over the iris is a sign of a hypopyon or hyphema, respectively, requiring emergent referral. Contact lens, recent eye surgery, and fluorescein uptake increase potential of a serious condition.',
                                ancillaryFind: [
                                    { type: 'protocol', modifier: 'visual acuity' },
                                    { type: 'protocol', modifier: 'fluorescein exam' },
                                ]
                            }
                        ],
                        disposition: [{ ...Disposition[0], modifier: 'chemical - irrigation. foreign body - fox shield. head trauma - stabilize neck. other - cover eye', planInstructions: ['eye irrigated for chemical exposure', 'Fox shield applied for foreign body', 'cervical spine stabilized for head trauma', 'affected eye covered'] }],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Thick, yellow or green discharge", noteTag: { target: 'pe', findingKey: 'noDischargeEye', abnormalKey: 'dischargeEye' } },
                    { text: "Painful", noteTag: { target: 'hpi', label: 'eye pain' } },
                    { text: "Light sensitivity", noteTag: { target: 'hpi', label: 'photophobia' } },
                    { text: "Inability to keep eye open", noteTag: { target: 'hpi', label: 'inability to keep eye open' } },
                    { text: "Trauma", noteTag: { target: 'hpi', label: 'trauma' } },
                    { text: "History foreign body getting better", noteTag: { target: 'hpi', label: 'history of foreign body sensation now improving' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['bacterial conjunctivitis', 'foreign body', 'inflammatory process'],
                                text: 'Thick, yellow or green discharge that continues throughout the day suggests bacterial conjunctivitis. Eye pain, light sensitivity, inability to open or keep the eye open, and foreign body sensation suggests a corneal or intraocular inflammatory process. Fast moving metal or glass slivers from an explosion or welding can penetrate the eye with symptoms that rapidly disappear. A history of a foreign body that is now “getting better” should be screened as a foreign body.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'mcp',
                                ddx: ['hordeolum (stye)'],
                                text: 'warm compress x 16 min, 4x day followed by massaging area.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['blepharitis'],
                                text: 'blepharitis (crusting of the eye in the morning with or without red, swollen eyelids): treatment is washing of the eyelashes daily with washcloth using warm water and non-tearing baby shampoo, warm compresses, lid massage. Instruct to avoid lotions, creams, make-up to the affected area. RTC if worsening or not improving within one week.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'warm compress (like stye), avoidance of make-up, and washing with warm water and tear free shampoo.'
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['dry eyes'],
                                text: '(tearing, blurry vision that clears with blinking, and a gritty sensation): treatment is artificial tears prn.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'artificial tears lubricating drops as needed'
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['viral conjunctivitis', 'allergic conjunctivitis'],
                                text: '(crusting, watery discharge with burning (viral) or itching (allergic)): viral is highly contagious. Treatment is with warm or cool compresses and topical antihistamine/decongestant drops.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'warm or cool compresses, topical antihistamine/decongestant drops, and contagion precautions'
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['subconjunctival hemorrhage'],
                                text: 'further evaluation is necessary when associated with trauma, is recurrent, or Soldier is on an anticoagulant',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'subconjunctival hemorrhage is a demarcated area of blood (outside of the iris) with normal vision, no discharge, light sensitivity, or foreign body sensation. Typically resolves in 1-2 weeks'
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "H-2",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Open Globe", noteTag: { target: 'hpi', label: 'open globe' } },
                    { text: "High Risk Laceration", noteTag: { target: 'hpi', label: 'high-risk laceration' } },
                    { text: "Decreased Visual Acuity", noteTag: { target: 'pe', findingKey: 'visualAcuityIntactBilaterally', abnormalKey: 'decreasedAcuityBl' } },
                    { text: "Double Vision", noteTag: { target: 'pe', findingKey: 'eomi', abnormalKey: 'diplopia' } }
                ],
                answerOptions: []
            },
            {
                text: "Eye exam visual",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red Flags" },
                    { text: "Fixed pupil", noteTag: { target: 'pe', findingKey: 'perrl', abnormalKey: 'fixedPupil' } },
                    { text: "Mod-severe pain", noteTag: { target: 'hpi', label: 'moderate to severe pain' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], modifier: 'fox shield/protectove cover. head trauma - stabilize neck', planInstructions: ['Fox shield or protective cover applied', 'cervical spine stabilized for head trauma'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of medical emergencies.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['open globe fracture', 'laceration', 'orbital compartment syndrome'],
                                text: 'Assess for life-threatening injuries (head, neck, and airway) before performing an eye exam with visual acuity. Access for signs of an open globe. Laceration of full thickness of eyelid, with orbital fat prolapse, through lid margin, involving lateral/medial/tear duct/or muscles, or associate with avulsion or malalignment requires referral. Decreased visual acuity and double vision along with pain, fixed pupil, and swelling around the eye are signs of a potential internal eye injury. Orbital compartment syndrome can develop which is a medical emergency requiring immediate treatment.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Significant redness, swelling", noteTag: [{ target: 'pe', findingKey: 'noRashes', abnormalKey: 'erythema' }, { target: 'pe', findingKey: 'lidsNormal', abnormalKey: 'lidEdema' }] },
                    { text: "Rash > 1 week", noteTag: { target: 'hpi', label: 'rash present > 1 week' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['cellulitis', 'dermatitis'],
                                text: 'Significant redness and swelling can be signs of cellulitis. Cellulitis is a relatively common complication of a stye. It requires further evaluation and treatment with oral antibiotics. Dermatitis and some systemic diseases can also present with an eyelid rash requiring further evaluation and treatment.'
                            }
                        ],
                        disposition: [Disposition[1]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['stye (hordeolum)'],
                                text: 'presents with redness, tenderness, and swelling of the eyelid. Initial treatment should be a warm compress placed on the area for 15 minutes four times per day with massage of the area after the warm compress. Return to clinic if becomes significantly painful, redness and swelling spreads, or not improving within one week.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'warm compress x 14min, 4x/day followed by massing area. RTC to clinic if the condition is worsening, new symptoms develop, or it is not improving within 1 week'
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['chalazion'],
                                text: 'presents with painless swelling of the eyelid. It is treated the same way as a stye and usually resolves within a couple of weeks.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'warm compress x 14min, 4x/day followed by massing area. RTC to clinic if the condition is worsening, new symptoms develop, or it is not improving within 1 week'
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['blepharitis'],
                                text: 'presents with bilateral crusting of the eye in the morning and may be associated with red, swollen eyelids, and dry eyes that improve with blinking. Treatment is washing of the eyelashes daily with washcloth using warm water and non-tearing baby shampoo, warm compresses, lid massage. Instruct to avoid lotions, creams, make-up to the affected area. RTC if worsening or not improving within one week.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'warm compress (like stye), avoidance of make-up, and washing with warm water and tear free shampoo. RTC to clinic if the condition is worsening, new symptoms develop, or it is not improving within 1 week'
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['contact dermatitis'],
                                text: 'skin reaction from an irritant. In a female, make-up is the most common cause. Evaluate for any new exposures, other areas involved. Instruct to avoid the most likely contact/cause and any lotions, creams, or soaps with perfumes, hair dyes, new shampoos, and eye make-up. Use hydrocortisone cream with precautions to avoid getting it in the eye.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'avoidance of the exposure and hydrocortisone ointment 1% twice a day for 1 week',
                                    medFind: [medList[21]]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "H-3",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Trauma", noteTag: { target: 'hpi', label: 'trauma' } },
                    { text: "Recent Surgery", noteTag: { target: 'hpi', label: 'recent surgery' } },
                    { text: "Chemical Exposure", noteTag: { target: 'hpi', label: 'chemical exposure' } },
                    { text: "Fluid Level over Iris, Pupil", noteTag: { target: 'hpi', label: 'fluid level over iris or pupil' } },
                    { text: "Neurologic Deficits", noteTag: { target: 'pe', findingKey: 'cnIiXiiGrosslyIntact', abnormalKey: 'cnDeficitSpecify' } }
                ],
                answerOptions: []
            },
            {
                text: "Eye exam",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red Flags" },
                    { text: "Observed foreign body", noteTag: { target: 'hpi', label: 'observed ocular foreign body' } },
                    { text: "Partial visual field affected", noteTag: { target: 'pe', findingKey: 'vffc', abnormalKey: 'visualFieldDeficit' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of medical emergencies.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['retinal detachment', 'foreign body', 'hypopyon', 'hyphema'],
                                text: 'Perform an eye exam with visual acuity. Decreased visual acuity following trauma may indicate a serious injury that requires immediate treatment. Retinal detachment is often preceded by flashes of light, new floaters, and black spots, these symptoms should prompt an ASAP dilated retinal exam by an eye care provider. A foreign body seen on exam should not be removed. Cover the eye with a protective fox shield or cup and discuss with the supervising privileged provider. A privileged provider order is necessary prior to irrigation of a foreign body except when immediate irrigation is required for a chemical exposure. A white or red layered fluid level over the iris is a sign of a hypopyon or hyphema, respectively, and requires emergent referral. If the decreased vision involves a distinct part of the visual field which includes a black spot that moves with your eye, the cause may be serious.',
                                ancillaryFind: [{ type: 'protocol', modifier: 'visual acuity' }]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "contact wearer", noteTag: { target: 'hpi', label: 'contact lens wearer' } },
                    { text: "Onset within 7 days", noteTag: { target: 'hpi', label: 'onset within 7 days' } },
                    { text: "Painful", noteTag: { target: 'hpi', label: 'eye pain' } },
                    { text: "Red", noteTag: { target: 'pe', findingKey: 'conjunctivaeClear', abnormalKey: 'conjunctivalInjection' } },
                    { text: "Headache", noteTag: { target: 'hpi', label: 'headache' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['keratitis', 'corneal abrasion', 'migraine'],
                                text: 'Wearing contacts increases the risk of keratitis and corneal abrasion. Fluorescein exam is the next step to evaluate for these causes. Visual acuity of contact wearer should be performed with and without glasses to evaluate for a change in vision not related to the contacts. Acute onset and pain are signs of a more concerning cause than the need for glasses. Migraine can be associated with temporary decreased vision or seeing spots prior to a headache (an aura).',
                                ancillaryFind: [
                                    { type: 'protocol', modifier: 'visual acuity' },
                                    { type: 'protocol', modifier: 'fluorescein exam' },
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['decreased visual acuity', 'retinal detachment'],
                                text: 'visual acuity worse than 20/40 requires a referral to optometry for evaluation for glasses. Worsening of the vision is gradual and often occurs in both eyes. Noticing the issue may occur with a specific activity like trying to read a sign, seeing a target at the range, or Soldier may present requesting an evaluation or been screened during a yearly readiness screening. (Note: protective mask inserts are not usually provided to personnel with uncorrected vision of 20/40 or better). Floaters are clumps of material in the gel-like substance in the back of your eye. They are common, usually benign and move around in your field of vision. They are not fixed to a particular location in the field of view or significantly obstruct the field of view. However, new floaters may be a sign of retinal detachment.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'decreased visual acuity worse than 20/40: gradual onset refer to optometry for evaluation for glasses. floaters are common and usually benign. However, new floaters may be a sign of retinal detachment and warrant immediate referral to supervising medical provider. Return to clinic if the condition is worsening or new symptoms develop',
                                    ancillaryFind: [
                                        { type: 'refer', modifier: 'optometry if VA < 20/40 gradual onset' }
                                    ]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "H-4",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Trauma", noteTag: { target: 'hpi', label: 'trauma' } },
                    { text: "Neurologic Deficits", noteTag: { target: 'pe', findingKey: 'cnIiXiiGrosslyIntact', abnormalKey: 'cnDeficitSpecify' } }
                ],
                answerOptions: []
            },
            {
                text: "Visual Acuity",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red Flags" },
                    { text: "Red Eye", noteTag: { target: 'pe', findingKey: 'conjunctivaeClear', abnormalKey: 'conjunctivalInjection' } },
                    { text: "Associated pain", noteTag: { target: 'hpi', label: 'associated pain' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], modifier: 'head trauma - stabilize neck', planInstructions: ['cervical spine stabilized for head trauma'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of medical emergencies.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['head/brain injury'],
                                text: 'Assess for potential life-threatening injuries (head, neck, and airway) before accessing for vision issues. If the double vision is related to a recent trauma to the head, neck, or back, then it may represent a serious injury to the brain. Neurologic deficits (trouble walking, talking) can indicate a serious problem requiring immediate evaluation.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Appears intoxicated", noteTag: { target: 'hpi', label: 'appears intoxicated' } },
                    { text: "With 1 eye shut", noteTag: { target: 'hpi', label: 'diplopia persists with one eye closed' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Cover one of the patient’s eyes and then the other, assessing whether the double vision persists or not. If double vision continues despite having one eye shut or if double vision is a new issue, the Soldier will need to be referred to an eye care provider (ophthalmologist or optometrist).'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [{ ...Disposition[3], modifier: 'optometry', planOrders: { referral: ['optometry'] } }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['diplopia'],
                                text: 'long-standing history of double vision or double vision caused by new eyeglasses may well indicate a need for evaluation of the eyeglass prescription. The Soldier should be given an appointment at the optometry clinic. Soldier should not drive a vehicle, fire a weapon, or perform other duties requiring depth perception',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Long-standing history or started with new eyeglasses, refer to optometry and patch the eye for symptomatic relief. No driving a vehicle, firing a weapon, or other duties requiring depth perception until the Soldier has been evaluated by an optometrist. Return to clinic if symptoms worsen or new symptoms develop.',
                                    ancillaryFind: [{ type: 'refer', modifier: 'optometrist' }],
                                    specLim: ['no driving', 'no firing weapon', 'no duties requiring depth perception']
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "I-1",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Skin Changes", noteTag: { target: 'pe', findingKey: 'normalSkin', abnormalKey: 'skinChanges' } },
                    { text: "Mass", noteTag: { target: 'pe', findingKey: 'noMassesBreast', abnormalKey: 'mass' } },
                    { text: "Bloody Nipple Discharge", noteTag: { target: 'pe', findingKey: 'noDischargeBreast', abnormalKey: 'dischargeBreast' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red Flags" },
                    { text: "T> 100.4", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "Red, swollen breast", noteTag: [{ target: 'pe', findingKey: 'noRashes', abnormalKey: 'erythema' }, { target: 'hpi', label: 'breast swelling' }] },
                    { text: "Focal breast pain but no other symptoms", noteTag: { target: 'pe', findingKey: 'nonTenderBreast', abnormalKey: 'tenderness' } },
                    { text: "Family H/O early breast cancer", noteTag: { target: 'hpi', label: 'family history of early breast cancer' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',

                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be an indication of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['mastitis', 'abscess', 'cancer'],
                                text: 'Skin changes, mass, or bloody nipple discharge are concerning symptoms that require further evaluation and imaging. Red, swollen breast can represent mastitis or an abscess that requires further evaluation and treatment.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Male with H/O testosterone supplement", noteTag: { target: 'hpi', label: 'male with history of testosterone supplement use' } },
                    { text: "Female breastfeeding", noteTag: { target: 'hpi', label: 'currently breastfeeding' } },
                    { text: "Repeat visit", noteTag: { target: 'hpi', label: 'repeat visit' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['gynecomastia', 'infection', 'mastalgia'],
                                text: 'Testosterone supplementation in exercise supplements can result in enlargement of breast tissue under the nipple. Enlarged breast tissue can be painful, especially when wearing body armor, further evaluation and counseling are warranted. Nursing mothers often have problems with cracked or infected nipples or have difficulty when the child is weaned, but further examination is required to rule out more concerning issues. Pain without other concerns that is not related to breastfeeding weaning, exercise, or cyclical pain with menstrual cycle requires further evaluation and may require imaging.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['breast pain', 'large breasts'],
                                text: 'women with a large amount of breast tissue can have discomfort associated with stretching of Cooper’s ligaments. It can be associated with shoulder, back, or neck pain and made worse with exercise. Educate the Soldier on the importance of supportive undergarments, ice compress/heat compress for inflammation, acetaminophen as needed for mild pain, and ibuprofen (1st line) or ketorolac (2nd line) as needed for moderate pain.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'educate the patient on importance of physical support (well-fitting bra). Ice/heat (1st line) or acetaminophen (2nd line) as needed for mild pain. Ibuprofen (1st line) or ketorolac (2nd line) as needed for moderate pain',
                                    medFind: [medList[0], medList[23], medList[24]]
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['chest extramammary/musculoskeletal pain'],
                                text: 'related to the chest wall and not the breast tissue. Ice/heat compresses as needed for inflammation. Medication: mentyl salicylate (1st line) or acetaminophen (2nd line) as needed for mild pain, and ibuprofen (1st line) or ketorolac (2nd line) as needed for moderate pain. Activity modifications should be considered as appropriate. RTC if no improving within 3 days, worsening symptoms, or development of new symptoms',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'ice/hear for inflammation, menthyl salicylate (1st line) or acetaminophen (2nd line) as needed for mild pain, ibuprofen (1st line) or ketorolac (2nd line) as needed for moderate pain. Activity modifications as needed. RTC if no improving within 3 days, worsening symptoms, or development of new symptoms',
                                    medFind: [medList[28], medList[0], medList[23], medList[24]],
                                    specLim: ['no running, jumping, rucking', 'walk at own pace/distance', 'may lift, carry, push up to 25 lbs.']
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['diffuse breast pain'],
                                text: 'diffuse breast pain is unlikely to be related to cancer. Provide reassurance. If the Soldier is concerned about the possibility of breast cancer after reassurance, refer to provider for consideration of an imaging study to provide reassurance. Treat discomfort with ice/heat (1st line) or acetaminophen (2nd line) as needed for mild pain and ibuprofen (1st line) or ketorolac (2nd line) as needed for moderate pain.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'ice/heat for inflammation, menthyl salicylate (1st line) or acetaminophen (2nd line) as needed for mild pain, ibuprofen (1st line) or ketorolac (2nd line) as needed for moderate pain. Provide reassurance. Refer to provider if Soldier is concerned about risk of breast cancer after reassurance. RTC if no improving within 3 days, worsening symptoms, or development of new symptoms',
                                    medFind: [medList[28], medList[0], medList[23], medList[24]],
                                }
                            }
                        ],
                        disposition: [Disposition[2]],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "I-2",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Positive hCG AND", noteTag: { target: 'hpi', label: 'positive hCG' } },
                    { text: "Pelvic Pain", noteTag: { target: 'hpi', label: 'pelvic pain' } },
                    { text: "H/O Ectopic Pregnancy", noteTag: { target: 'hpi', label: 'history of ectopic pregnancy' } },
                    { text: "Vaginal Bleeding", noteTag: { target: 'hpi', label: 'vaginal bleeding' } }
                ],
                answerOptions: []
            },
            {
                text: "Draw the following labs",
                type: "action",
                questionOptions: [{ text: 'hCG' }],
                answerOptions: []
            },
            {
                text: "Red Flags?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” They can be signs of significant underlying medical problems.',
                            },
                            {
                                type: 'dmp',
                                ddx: ['ectopic pregnancy', 'miscarriage'],
                                text: 'Check a urine hCG. If the urine hCG is negative, confirm negative with a serum hCG. Positive hCG with pelvic pain or history of a prior ectopic pregnancy increases the possibility of an ectopic pregnancy. Vaginal bleeding suggests a possible miscarriage or complication of pregnancy.',
                                ancillaryFind: [
                                    { type: 'lab', modifier: 'urine hCG' },
                                    { type: 'lab', modifier: 'serum hCG' },
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Positive HCG without other symptoms?",
                type: "choice",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['pregnancy'],
                                text: 'Refer Soldiers with a positive pregnancy test to the AEM. The Soldier will need to receive initial pregnancy counseling that includes medications and foods to avoid, importance of a daily prenatal vitamin, avoidance of alcohol, pregnancy profile, and referral to obstetrics-gynecology clinic. These services are also sometimes provided by the clinic nurse depending on local protocol.',
                                // required by DHA for initial pregnancy. I have to double check my favorite orders in Genesis to make sure I get all of them.
                                ancillaryFind: [
                                    { type: 'protocol', modifier: 'initial pregnancy counseling' },
                                    { type: 'refer', modifier: 'OB/GYN' },
                                    { type: 'med', modifier: 'prenatal vitamin / Folate' },
                                    { type: 'lab', modifier: 'TSH' },
                                    { type: 'lab', modifier: 'HIV' },
                                    { type: 'lab', modifier: 'TSH' },
                                    { type: 'lab', modifier: 'TSH' },
                                    { type: 'lab', modifier: 'TSH' },
                                    { type: 'rad', modifier: '1TM US' },

                                ],
                                specLim: ['pregnancy profile']
                            }
                        ],
                        next: null,
                        selectAll: false
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['taking contraception', 'increased exercise / stress'],
                                text: 'there are multiple causes of a late cycle that are unrelated to pregnancy to include birth control medications, increasing exercise regimen, and stress. Average menstrual cycle is 28 days but can range from 24 to 38 days. Instruct the Soldier to avoid alcohol and NSAID medications (to include Ibuprofen, naproxen, or ketorolac). Return to the clinic in one week if she still has not had a cycle.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Counsel the Soldier to avoid alcohol and NSAID medications. Return to clinic in 1 week if she still has not had a cycle.'
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "I-3",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Sexual Assault", noteTag: { target: 'hpi', label: 'sexual assault' } },
                    { text: "Trauma", noteTag: { target: 'hpi', label: 'trauma' } },
                    { text: "Severe Pain", noteTag: { target: 'hpi', label: 'severe pain' } },
                    { text: "Pregnant", noteTag: { target: 'hpi', label: 'pregnant' } }
                ],
                answerOptions: []
            },
            {
                text: "Draw the following lab",
                type: "action",
                questionOptions: [{ text: 'urine hCG' }],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Non-midline pelvic pain", noteTag: { target: 'hpi', label: 'non-midline pelvic pain' } },
                    { text: "Pain with intercourse", noteTag: { target: 'hpi', label: 'dyspareunia' } },
                    { text: "Post menopause", noteTag: { target: 'hpi', label: 'postmenopausal' } },
                    { text: "Bleeding > 10 days not on birth control", noteTag: { target: 'hpi', label: 'bleeding > 10 days off birth control' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['sexual assault', 'miscarriage', 'pelvic inflammatory disease', 'malignancy'],
                                text: 'If due to Sexual Assault, immediately notify the supervising privileged provider. Do not leave the victim alone. Ask if she would prefer a female medic/privileged provider if one is available. If bleeding is over one week late or the previous bleeding was spotting, it could represent a pregnancy. Bleeding during pregnancy (positive hCG) can represent a miscarriage or complication of pregnancy and needs to be seen ASAP. Non-midline pelvic pain and pain with intercourse are signs of pelvic inflammatory disease. Bleeding after menopause (vaginal bleeding in a 45 y/o or older woman who had no menstrual cycles for 12 months) needs to be evaluated for possible malignancy. Heavy vaginal bleeding (vaginal bleeding enough to soak through one (1) or more tampons or sanitary pads per hour) requires immediate referral to supervising medical provider.',
                                ancillaryFind: [
                                    { type: 'protocol', modifier: 'notify provider immediately for sexual assault. Do not leave patient alone' },
                                    { type: 'lab', modifier: 'urine hCG' },
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: [3, 4],
                        selectAll: false
                    }
                ]
            },
            {
                text: "Obtain the following information",
                type: "action",
                questionOptions: [{ text: 'Menses History: Length, Severity (clots, #pads), Medications' }],
                answerOptions: []
            },
            {
                text: "Positive hCG without other symptoms?",
                type: "choice",
                questionOptions: [
                    { text: "New problem", noteTag: { target: 'hpi', label: 'new problem' } },
                    { text: "Failed previous self-care", noteTag: { target: 'hpi', label: 'failed previous self-care' } },
                    { text: "Menstrual pain onset after 25 y/o", noteTag: { target: 'hpi', label: 'menstrual pain onset after age 25' } },
                    { text: "Progression of symptoms", noteTag: { target: 'hpi', label: 'progression of symptoms' } },
                    { text: "Menses < 21 or > 35 days", noteTag: { target: 'hpi', label: 'menstrual cycle < 21 or > 35 days' } },
                    { text: "Spotting >1 pad/2hrs", noteTag: { target: 'hpi', label: 'spotting > 1 pad per 2 hours' } },
                    { text: "Prevents normal duties", noteTag: { target: 'hpi', label: 'symptoms prevent normal duties' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['adenomyosis', 'endometriosis', 'fibroids', 'taking contraception'],
                                text: 'Most common problems are irregular and painful periods. Menstrual pain starting after age 25, progressive worsening of symptoms, and poor relief with Ibuprofen are symptoms of a secondary cause to include adenomyosis, endometriosis, or fibroids. Spotting (light vaginal bleeding that occurs outside of a woman’s usual menstrual cycle) on Depo-Provera, Nexplanon, or intrauterine device (IUD) is not uncommon but should be examined further. Menses lasting for over five days, more often than every 21 days or less often than 35 days, or bleeding in between menses is considered abnormal. Soaking a pad or tampon more often than every hour or interferes with daily activities is considered heavy.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['dysmenorrhea'],
                                text: 'bothersome menstrual cramping (dysmenorrhea) usually lasts about 24 hours. It may be relieved by naproxen or ibuprofen for five to seven days. Ketorolac can be used on presentation for moderate pain. Seldom is discomfort such that the Soldier is unable to perform normal activities. Give the Soldier symptomatic medication and instructions for use. Instruct the Soldier to return if the symptoms are worsening, new symptoms develop, or the minor-care protocol is not controlling the symptoms such that the problem is preventing performance of normal duties. A privileged provider can evaluate further and may prescribe additional medications to help decrease the symptoms during future menstrual cycles.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'provide NSAID like naproxen or ibuprofen as needed for pain to be taken with food for up to 7 days. Ketorolac as a 1 x dose for moderate pain. A warm compress may also be placed over the abdomen to help with the discomfort. RTC if symptoms are worsening, new symptoms developing, or symptoms are not controlled with the MCP',
                                    medFind: [medList[23], medList[30]],
                                    specLim: ['aerobic exercise at own pace/distance x 3 days', 'must have access to restroom every hour']
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "I-4",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Fever", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "Pregnant", noteTag: { target: 'hpi', label: 'pregnant' } },
                    { text: "Non-midline Pelvic Pain", noteTag: { target: 'hpi', label: 'non-midline pelvic pain' } },
                    { text: "Pain with Intercourse", noteTag: { target: 'hpi', label: 'dyspareunia' } }
                ],
                answerOptions: []
            },
            {
                text: "Draw the following labs",
                type: "action",
                questionOptions: [{ text: 'urine hCG' }],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Recurrent vaginitis", noteTag: { target: 'hpi', label: 'recurrent vaginitis' } },
                    { text: "Presence of IUD", noteTag: { target: 'hpi', label: 'IUD in place' } },
                    { text: "Vaginal discharge", noteTag: { target: 'pe', findingKey: 'noDischargeGyn', abnormalKey: 'dischargeGyn' } },
                    { text: "Genital lesion, ulcer", noteTag: { target: 'pe', findingKey: 'normalAppearanceGyn', abnormalKey: 'lesionUlcerGyn' } },
                    { text: "Vaginal lump, mass", noteTag: { target: 'pe', findingKey: 'normalAppearanceGyn', abnormalKey: 'massGyn' } },
                    { text: "Pelvic pain during exercise", noteTag: { target: 'hpi', label: 'pelvic pain during exercise' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['pelvic inflammatory disease', 'vaginal infection', 'recurrent infection'],
                                text: 'Fever, non-midline pelvic pain, and pain with intercourse are symptoms of pelvic inflammatory disease, which is a serious infection requiring further evaluation. Vaginal infections and certain medications have a higher risk during pregnancy. Recurrent infections or infections that failed initial therapy require treatment regimens and closer observation. Vaginal discharge, lesion, or ulcer requires an invasive physical exam with laboratory evaluation. If facilities for a speculum physical exam and/or microscopic evaluation are not available and evacuation is not feasible, then treat according to history in minor-care protocol section.',
                                ancillaryFind: [
                                    { type: 'protocol', modifier: 'speculum exam *credentialed provider only*' },
                                    { type: 'lab', modifier: 'microscopic laboratory evaluation' }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Moderate vaginal pain", noteTag: { target: 'hpi', label: 'moderate vaginal pain' } },
                    { text: "Presentation different from the treatment protocol descriptions", noteTag: { target: 'hpi', label: 'atypical presentation' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['vaginitis'],
                                text: 'Vaginitis may have an atypical presentation. In these situations, a more detailed evaluation is required.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'When facilities for a speculum exam and/or microscopic evaluation are not available and evacuation is unfeasible, the Soldier may be treated according to the history below.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['yeast infection (candidiasis)'],
                                text: 'presents with a scant amount of thick, white (cottage cheese like) discharge that is usually odorless and may be associated with vulvar itching, soreness, and dysuria. Symptoms are often worse the week before a menstrual cycle. Vaginal pH is typically normal (pH of 4-4.5). Treat with fluconazole',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'treat with fluconazole. RTC if symptoms are worsening, new symptoms developing, or MCP does not resolve the symptoms'
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['bacterial vaginosis'],
                                text: 'presents with a thin, greyish discharge, vaginal pH greater than 4.5, and a fishy smell (prominent when 10% potassium chloride is added to a slide of vaginal discharge) without signs of inflammation. Symptoms are often pronounced during menstrual cycle or after intercourse. Treat with metronidazole for seven days. Instruct the Soldier to return if the symptoms are worsening, new symptoms develop, or the minor-care protocol does not resolve the symptoms',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'treat with metronidazole for 7 days. RTC if symptoms are worsening, new symptoms developing, or MCP does not resolve the symptoms',
                                    medFind: [medList[29]]
                                }
                            }
                        ],
                        disposition: [Disposition[2]],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "I-5",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Draw the following lab",
                type: "action",
                questionOptions: [{ text: 'urine hCG' }],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Pregnant", noteTag: { target: 'hpi', label: 'pregnant' } },
                    { text: "Abnormal previous pap", noteTag: { target: 'hpi', label: 'abnormal previous pap smear' } },
                    { text: "Total hysterectomy", noteTag: { target: 'hpi', label: 'history of total hysterectomy' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier’s menstrual cycle is late, check a pregnancy test. If the Soldier is pregnant, refer to the AEM. Look in lab results for previous pap smears. If there has been an abnormal pap lab result, look for the clinical note that details the plan of care. If a plan of care is not found or last pap smear sample was inappropriate, refer to supervising medical provider. Determine if the plan was followed and discuss with the AEM to determine care.',
                            }
                        ],
                        disposition: [Disposition[0]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "1st pap over 21 y/o" },
                    { text: "21-29 y/o pap/3 yrs" },
                    { text: "30+ y/o pap/3 yrs or pap and HPV/5 yrs if tests are negative" },
                    { text: "Additional screening: HPV vaccine and G/C screening" }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'Confirm the current USPSTF standards. Initial Pap smear should be performed starting at 21 years old. From ages 21-29 years old, Pap smear should be performed every three years. From age 30 and older, Pap smear can be performed every three years or Pap smear and HPV testing every five years if both tests are negative. HPV vaccine is recommended up to age 26. G/C screening is recommended yearly for women less than 26 y/o.'
                            }
                        ],
                        disposition: [{ ...Disposition[4], text: 'Schedule Appointment' }],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'Confirm the current USPSTF standards. Initial Pap smear should be performed starting at 21 years old. From ages 21-29 years old, Pap smear should be performed every three years. From age 30 and older, Pap smear can be performed every three years or Pap smear and HPV testing every five years if both tests are negative. HPV vaccine is recommended up to age 26. G/C screening is recommended yearly for women less than 26 y/o.'
                            }
                        ],
                        disposition: [{ ...Disposition[4], text: 'Schedule Appointment' }],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "I-6",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Draw the following lab",
                type: "action",
                questionOptions: [{ text: 'urine hCG' }],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Pregnant", noteTag: { target: 'hpi', label: 'pregnant' } },
                    { text: "Medication side-effects", noteTag: { target: 'hpi', label: 'contraceptive medication side-effects' } },
                    { text: "H/O recent unprotected sex", noteTag: { target: 'hpi', label: 'recent unprotected sex' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['pregnant', 'side effects of current contraceptive'],
                                text: 'Determine date of last menstrual cycle. Check a pregnancy test if the Soldier’s menstrual cycle is late. Determine history of previous contraceptive use. If the Soldier is having side-effects from her current birth control or has had recent unprotected sex, refer for further evaluation.',
                                ancillaryFind: [{ type: 'lab', modifier: 'urine hCG' }]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Discuss effectiveness of each type of contraceptive" },
                    { text: "Discuss contraceptive preferences" },
                    { text: "Discuss additional benefits" }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[4], text: 'Schedule appointment or referral' }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'Long acting contraceptives are the most effective (surgical/permanent, IUD, implantable). Injectable, oral, patch, vaginal ring effectiveness is partially based on consistent, correct use. Condoms and behavioral modification are least effective. Choose the most effective method that the Soldier will be able to use successfully. If male, discuss the permanent nature of the vasectomy procedure (*Refer to L-5, Requests a Vasectomy), discuss with AEM, and follow local protocol for referral. Discuss potential side effects of hormonal contraceptives. Estrogen-progesterone decrease menstrual symptoms, acne, and hirsutism. Progesterone and IUDs decrease menstrual symptoms. Longer term contraception to include injectable types have a risk of irregular bleeding, spotting. Discuss Soldier preferences and history with AEM. Check hCG if requesting medroxprogesterone acetate intramuscular injection. Schedule appointment with supervising privileged provider for a more thorough discussion of contraceptive options and discussion of potential side effects. Schedule accordingly: routine appointment (injectable, oral, patch, ring) or procedural appointment or referral based on supervising privileged provider preferences (implantable, IUD).',
                                ancillaryFind: [
                                    { type: 'protocol', modifier: 'discuss contraceptive options' }
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [{ ...Disposition[4], text: 'Schedule appointment or referral' }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-1",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Airway Compromise/Swelling", noteTag: { target: 'hpi', label: 'airway compromise or swelling' } }
                ],
                answerOptions: []
            },
            {
                text: "Red Flags?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            }
                        ],
                        disposition: [Disposition[0]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: ''
                            }
                        ],
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "New medication", noteTag: { target: 'hpi', label: 'new medication' } },
                    { text: "Fever", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "Painful (not a sunburn)", noteTag: { target: 'hpi', label: 'painful rash (not sunburn)' } },
                    { text: "Failed previous treatment or worsening", noteTag: { target: 'hpi', label: 'failed previous treatment or worsening' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['drug eruption'],
                                text: 'Skin rash associated with a medication, fever, or is painful (but not due to a sunburn) has the potential to be very serious. Further evaluation is indicated when it has failed previous treatment or is worsening. Certain anatomical locations present with a higher risk of complications to include the face, genitals area, or inhibiting a joint function.',
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Change in color", noteTag: { target: 'hpi', label: 'change in color' } },
                    { text: "Oozing blood or fluid", noteTag: { target: 'hpi', label: 'oozing blood or fluid' } },
                    { text: "Present > 4 weeks", noteTag: { target: 'hpi', label: 'present > 4 weeks' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Change in a lesion or oozing of fluids require further evaluation. Skin lesions that have been present for over four weeks may represent a symptom of a systemic condition.'
                            }
                        ],
                        disposition: [Disposition[1]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier is already on a treatment for this issue, has not finished the current treatment, and the issues is not getting worse, then instruct the Soldier to continue with the current treatment for the full course. Some skin issues can take two to three weeks or potentially longer for them to work. Confirm with your supervising NCO or supervising privileged provider before returning the Soldier to work. If you recognize the skin lesion, then screen according to the identified skin condition. If you do not recognize the skin lesion, refer the Soldier to the AEM for further evaluation.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Continue the current skin treatment regimen if it has not been completed/followed for the necessary amount of time (usually 2-3 weeks). Screen according to pertinent algorithm if you can identify the skin contision. Refer to AEM for further evaluation if you cannot identify the skin condition '
                                }
                            }
                        ],
                        disposition: [Disposition[2]],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-2",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Check hCG",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Requesting birth control", noteTag: { target: 'hpi', label: 'requesting birth control' } },
                    { text: "Positive hCG", noteTag: { target: 'hpi', label: 'positive hCG' } },
                    { text: "Draining lesion", noteTag: { target: 'pe', findingKey: 'noLesions', abnormalKey: 'lesionSpecify' } },
                    { text: "Acute onset", noteTag: { target: 'hpi', label: 'acute onset' } },
                    { text: "Requiring limitations in protective equipment", noteTag: { target: 'hpi', label: 'requires limitations in protective equipment' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Birth control and a positive hCG requires additional counseling that should be provided by the supervising privileged provider. Hyperandrogenism requires additional evaluation. Draining lesions requires more aggressive therapy. Acute onset of acne symptoms for the first time after age 18 requires further evaluation'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Acne interferes with wearing equipment", noteTag: { target: 'hpi', label: 'acne interferes with wearing equipment' } },
                    { text: "Moderate to severe inflammatory acne", noteTag: { target: 'hpi', label: 'moderate to severe inflammatory acne' } },
                    { text: "Scarring or hyperpigmentation", noteTag: { target: 'hpi', label: 'scarring or hyperpigmentation' } },
                    { text: "Failed initial treatment", noteTag: { target: 'hpi', label: 'failed initial treatment' } },
                    { text: "Appears very self conscious", noteTag: { target: 'hpi', label: 'appears very self-conscious' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Moderate to severe acne or acne on the back or interferes with wearing equipment requires evaluation for oral medications and temporary profile. Scarring and hyperpigmentation requires more aggressive therapy to avoid further permanent scarring. There can be psychological effects from acne. It is important to identify Soldiers that are very self-conscious and escalating the treatment regimen to quickly control the acne.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Moderate to severe acne or acne on the back or interferes with wearing equipment requires evaluation for oral medications and temporary profile. Scarring and hyperpigmentation requires more aggressive therapy to avoid further permanent scarring. There can be psychological effects from acne. It is important to identify Soldiers that are very self-conscious and escalating the treatment regimen to quickly control the acne.'
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-3",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Facial Cellulitis", noteTag: { target: 'pe', findingKey: 'noLesions', abnormalKey: 'cellulitis' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Abscess requiring drainage on face or neck", noteTag: { target: 'pe', findingKey: 'noLesions', abnormalKey: 'abscessDerm' } },
                    { text: "Signs of scarring", noteTag: { target: 'hpi', label: 'signs of scarring' } },
                    { text: "Requiring limitations on protective equipment", noteTag: { target: 'hpi', label: 'requires limitations on protective equipment' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['facial cellulitis', 'abscess'],
                                text: 'Facial cellulitis or a draining abscess are signs of a skin infection and not pseudofolliculitis barbae. These conditions require further evaluation and treatment. Cellulitis of the face can have life threatening complications.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Failed conservative therapy", noteTag: { target: 'hpi', label: 'failed conservative therapy' } },
                    { text: "Requesting profile", noteTag: { target: 'hpi', label: 'requesting profile' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'After failure of conservative therapy and lifestyle modifications, a permanent profile may need to be considered. Refer to the AEM for counseling prior to initiating the next step in therapy'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['acne', 'pseudofolliculitis barbae'],
                                text: 'shaving routine modifications are the first line in treatment. The following adjustments can help reduce the penetration of the inter-follicular skin by the hair shaft. Instruct the Soldier to wash the face in a circular motion with soap and warm water once a day to free any embedded hairs. Use a warm compress or warm water on the face before shaving and apply generous amounts of shaving cream for five minutes before shaving to soften the hair. Use a single blade razor, shave in the direction of hair growth, and avoid stretching the skin during shaving to reduce the production of very short hairs. Medication can be used in conjunction with the shaving routine modifications. A topical retinoid at night with or without the combination of a low potency topical steroid. Bumps associated with pseudofolliculitis barbae can remain for a few months after treatment has been started. Instruct the Soldier to return if the symptoms are worsening, new symptoms develop, or the minor-care protocol does not appear to be helping after a few weeks.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Counsel the Soldier on shaving routine modification to include washing the face in a circular motion, warm compress and leaving shaving cream on for 5 min prior to shaving, and using a single blade razor. Topical retinoid with or without a low potency steroid can be used once a day at night as an adjunct. RTC if symptoms are worsening, new symptoms developing, or symptoms are not controlled with the MCP',
                                    ancillaryFind: [{
                                        type: 'med',
                                        modifier: "tretinoin / topical retinoid"
                                    }],
                                    medFind: [medList[21]]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-4",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Scaling with Visible Inflammation", noteTag: [{ target: 'pe', findingKey: 'smoothSurface', abnormalKey: 'scaling' }, { target: 'pe', findingKey: 'noRashes', abnormalKey: 'erythema' }] },
                    { text: "Abnormal Sensation", noteTag: { target: 'pe', findingKey: 'intactToLightTouch', abnormalKey: 'decreasedSensationSpecify' } },
                    { text: "Painful Erosions", noteTag: { target: 'hpi', label: 'painful erosions' } }
                ],
                answerOptions: []
            },
            {
                text: "Red Flags present?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.”'
                            },
                            {
                                type: 'dmp',
                                ddx: ['seborrheic dermatitis'],
                                text: 'Visible inflammation with patchy, orange to salmon-colored or grayish plaques covered with yellowish, greasy scales, concretions of scale around hair shafts, lesions consisting of fissures, oozing, and crusting, are all signs of a more severe form of scalp seborrheic dermatitis.'
                            },
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "2nd complaint", noteTag: { target: 'hpi', label: 'second complaint' } },
                    { text: "Medicated shampoo not (stopped) working", noteTag: { target: 'hpi', label: 'medicated shampoo no longer working' } },
                    { text: "Developed new/worsening symptoms", noteTag: { target: 'hpi', label: 'developed new or worsening symptoms' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['dandruff'],
                                text: 'Dandruff can be a chronic relapsing condition even in its mild form. All Antifungal shampoos are not the same and Soldiers may have different responses to them. OTC treatment may take some trial and error to find the shampoo that is right for the Soldier. Inflammation, lesions with oozing and crusting are signs that the symptoms are getting worse and the Soldier needs to be evaluated inside of a clinic setting.',
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['mild dandruff'],
                                text: 'there are some risk factors that make a Soldier more susceptible. Some risk factors include if the Soldier is male, Soldier has excessively oily skin and hair and/or if the Soldier suffers from certain diseases (ex. Parkinson’s disease, HIV). antifungal shampoo used daily (two to three times per week minimal) for several weeks and remission is achieved. Manage stress levels, spend time (a few minutes) outdoors in the sun (DO NOT sunbathe). Instruct the Soldier to seek medical assistance if mild dandruff is still present and not improving after three to four weeks of antifungal shampoo use, symptoms worsen, or new symptoms begin.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Antifungal shampoo used daily (minimum of 2-3 x per week) or several weeks and remission is achieved. Manage stress levels. Spend time (a few minutes) outdoors in the sun (DO NOT sunbathe). RTC if mild dandruff is still present after 3-4 weeks of antifungal shampoo use, symptoms worsen, or new symptoms begin.',
                                    ancillaryFind: [
                                        {
                                            type: 'med', modifier: 'selenium sulfide 2.5% shampoo'
                                        }
                                    ]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-5",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [{ text: 'no red flags' }],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "New medication", noteTag: { target: 'hpi', label: 'new medication' } },
                    { text: "Lack hair follicles", noteTag: { target: 'hpi', label: 'absence of hair follicles on exam' } },
                    { text: "Smooth, circular hair loss", noteTag: { target: 'hpi', label: 'smooth, circular hair loss' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['medication induced hair loss', 'scarring', 'alopecia areata'],
                                text: 'Examples of medications that can result in hair loss are propranolol, ketoconazole, isotretinoin, colchicine, and cholesterol medications. If hair follicles are not present on exam, then scarring hair loss is more likely requiring a referral to dermatology. Alopecia areata is described as smooth, circular discrete hair loss that occurs over a couple of weeks. Refer to a privileged provider for consideration of intra-lesion steroid injections.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Tinea capitis", noteTag: { target: 'hpi', label: 'tinea capitis' } },
                    { text: "Papules, pustules", noteTag: { target: 'pe', findingKey: 'noLesions', abnormalKey: 'lesionSpecify' } },
                    { text: "Erythema", noteTag: { target: 'pe', findingKey: 'noRashes', abnormalKey: 'erythema' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['tinea capitis'],
                                text: 'Tinea capitis is a fungal infection of the scalp that presents with itching, scaling, and hair loss. It is common in kids but can occur in adults. Treatment is with an oral antifungal. Papules, pustules, and erythema are signs of inflammation which require further evaluation.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['traction alopecia'],
                                text: 'hair loss associated with traction being applied to hair for an extended period of time from tight hair styles often over the frontal and temporal areas. It is associated with traction folliculitis which includes erythema, papules, and sterile pustules. Instruct Soldier to avoid tight hair styles, chemical straighteners, and heating the hair follicle (curling iron, straight iron) till it has resolved. Refer to AEM if signs of inflammation are present to evaluate for treatment with a high potency topical steroid or intra-lesion steroid inject.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'counsel Soldier to avoid tight hair styles, chemical relaxants, and applying heat to hear until resolved. Refer to AEM for further evaluation if signs of inflammation are present. RTC if symptoms worsen or new symptoms begin'
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['male/female pattern hair loss'],
                                text: 'male pattern hair loss often occurs after age 30 with hair loss over the frontal, temporal, and top of the head. On examination hair follicles with a decreased caliber will be seen. Female pattern hair loss occurs over the front and top of the head. It most often occurs after menopause. Instruct the Soldier on the diagnosis',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'discuss the suspected diagnosis with the AEM and then provide counseling to the patient. RTC if symptoms worsen or new symptoms begin'
                                }
                            },
                            {
                                type: 'dmp',
                                text: 'Refer to AEM if does not meet either of the above patterns. Return to clinic if symptoms worsen or new symptoms develop.'
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-6",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Diabetic Soldiers", noteTag: { target: 'hpi', label: 'diabetic' } },
                    { text: "Significant erosions/ulcerations or malodor in affected area", noteTag: { target: 'hpi', label: 'significant erosions, ulcerations, or malodor in affected area' } },
                    { text: "Soldiers w/weakened immune systems", noteTag: { target: 'hpi', label: 'weakened immune system' } }
                ],
                answerOptions: []
            },
            {
                text: "Red Flags present?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.”'
                            },
                            {
                                type: 'dmp',
                                ddx: ['athlete\'s foot', 'secondary bacterial infection'],
                                text: 'Peeling, cracking, redness, blisters, and breakdown of the skin with itching and burning are characteristics of both dry skin and athlete’s foot. If untreated, the fungal infection can lead to a severe secondary bacterial infection.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Rash with no improvement or response to medication", noteTag: { target: 'hpi', label: 'rash with no improvement or response to medication' } },
                    { text: "Blisters and ulcers", noteTag: { target: 'hpi', label: 'blisters and ulcers' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Some fungal infections are unresponsive to topical medications and a systemic antifungal treatment is required. Ulcers increase the risk of a secondary bacterial infection.'
                            }
                        ],
                        disposition: [Disposition[1]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['interdigital tinea pedis', 'hyperkeratotic tinea pedis', 'vesiculobullous tinea pedis'],
                                text: 'this type of fungal infection requires keratin for growth, which restricts the infection to the superficial skin, hair, and nails. Interdigital tinea pedis, hyperkeratotic (moccasin-type) tinea pedis and vesiculobullous (inflammatory) tinea pedis are the three major categories of tinea pedis infections. topical antifungal therapy can used to cure a fungal infection which has no secondary infection. Antifungal cream is applied twice a day for four to eight weeks. Instruct the Soldier to return to the clinic if the fungal infection does not respond to OTC medications, symptoms worsen, new symptoms develop. Prevention measures: athlete\'s foot can be spread through direct and indirect contact: direct, skin-to-skin contact, as may occur when an uninfected person touches the infected area of somebody with athlete\'s foot or indirect contact, in which the fungi can infect people via contaminated surfaces, clothing, socks, shoes, bed sheets, and towels. Instruct Soldier to keep his or her feet clean and dry, change socks regularly, wear well ventilated shoes and provide feet protection in public places. Use antifungal powder daily, alternate shoes and do not share shoes.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Antifungal lotion, ointment, powder, or spray-allied twice a day for 4-8 weeks. RTC if the fungal infection does not respond to medications, symptoms worsen, new symptoms develop. Prevention: instruct patient to keep their feet dry, change socks regularly, wear well ventilated shoes and provide feet protection in public places. Use antifungal powder daily, alternate shoes and do not share shoes.',
                                    medFind: [medList[41]]
                                }
                            },
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-7",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Diabetes", noteTag: { target: 'hpi', label: 'diabetes' } },
                    { text: "Immunodeficiency", noteTag: { target: 'hpi', label: 'immunodeficiency' } }
                ],
                answerOptions: []
            },
            {
                text: "Red Flags present?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], modifier: 'Perform potassium hydroxide (KOH) examination', planOrders: { lab: ['potassium hydroxide (KOH) examination'] } }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.”'
                            },
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Itchy, red rash in the groin area", noteTag: { target: 'hpi', label: 'itchy, red rash in the groin area' } },
                    { text: "No improvement in 2 weeks", noteTag: { target: 'hpi', label: 'no improvement in 2 weeks' } },
                    { text: "Reoccurring infection", noteTag: { target: 'hpi', label: 'recurring infection' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], modifier: '' }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['diabetes', 'fungal infection', 'bacterial infection'],
                                text: 'Diabetes can affect every part of the body, including the skin. Soldiers with diabetes are more susceptible to skin conditions such as bacterial infections and fungal infections. Although common infections can be self-treated, the Soldier should see a privileged provider to rule out other more serious diabetic related skin conditions.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Itchy, red ring-shaped rash in the groin area?",
                type: "choice",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'Some infections and rashes do not respond well to OTC medications and infections may not get better or may reoccur within a few weeks. These Soldiers need to be evaluated to rule out more serious skin conditions. A normal infection may respond better to a prescription strength antifungal.'
                            }
                        ],
                        disposition: [Disposition[1]],
                        next: null,
                        selectAll: false
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Note: In the absence of any of the preceding conditions, minor-care is appropriate.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['tinea cruris'],
                                text: 'far more common in men than women. Predisposing factors include copious sweating, obesity, diabetes, and immunodeficiency. OTC medication: topical antifungal medication twice a day for two weeks. Instruct Soldier to keep groin area clean and dry and return to clinic if symptoms worsen, new symptoms develop, symptoms not improving within two weeks, or if the infection returns within a few weeks after using OTC Medications.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'topical antifungal medications twice a day for 2 weeks. Instruct patient to keep groin area clean and dry and RTC if symptoms worsen, new symptoms develop, symptoms not improving within 2 weeks, or if the infection returns within a few weeks after using medications. Preventive - hygiene',
                                    medFind: [medList[41]],
                                    ancillaryFind: [{ type: 'med', modifier: 'clotrimazole 1% cream' }]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-8",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [{ text: 'no red flags' }],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Failed treatment", noteTag: { target: 'hpi', label: 'failed treatment' } },
                    { text: "Widespread", noteTag: { target: 'hpi', label: 'widespread involvement' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], modifier: 'perform potassium hydroxide (KOH) examination', planOrders: { lab: ['potassium hydroxide (KOH) examination'] } }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['tinea versicolor'],
                                text: 'Tinea versicolor that has failed initial therapy or is widespread may require systemic treatment. Presence of scale in the area and a positive KOH test confirms treatment failure requiring systemic treatment. Refer to the supervising privileged provider for counseling and evaluation for treatment.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Recurrent", noteTag: { target: 'hpi', label: 'recurrent' } },
                    { text: "Unidentified", noteTag: { target: 'hpi', label: 'unidentified lesion' } },
                    { text: "Atypical presentation", noteTag: { target: 'hpi', label: 'atypical presentation' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['tinea versicolor'],
                                text: 'Tinea versicolor often reoccurs. When this occurs, additional counseling to the Soldier is required to help prevent further occurrences. Refer to the AEM for additional counseling and preventative measures. If it is an atypical presentation that you do not recognize, refer to the AEM for further evaluation and treatment'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['tinea versicolor'],
                                text: 'treat with topical terbinafine twice a day for one week. Selenium sulfide 2.5% shampoo lathered over the affected area and left for 10 minutes once a week is also effective. Instruct the Soldier that hypo/hyperpigmentation of the area may remain for months after effective treatment. If the presentation is not classic for tinea versicolor, screen according to the appropriate protocol and discuss with the AEM. Return to the clinic for worsening symptoms, new symptoms, or presence of scale in the lesions after treatment.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Topical antifungal medications twice a day for 1 week. Instruct patient that the hypo/hyper pigmented areas can remain for months after effective treatment. If the presentation is atypical, screen according to the identified lesion. If not able to identify the lesion, refer to the AEM for further evaluation and treatment. RTC for worsening symptoms, new symptoms, or presence of scale in the lesions after treatment.',
                                    ancillaryFind: [{ type: 'med', modifier: 'selenium sulfide 2.5% shampoo' }],
                                    medFind: [medList[41]],
                                }

                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-9",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Location over Tailbone", noteTag: { target: 'hpi', label: 'location over the tailbone' } },
                    { text: "SIRS Criteria", noteTag: { target: 'hpi', label: 'meets SIRS criteria' } },
                    { text: "Worsening on Antibiotics", noteTag: { target: 'hpi', label: 'worsening on antibiotics' } },
                    { text: "Palm of Hand", noteTag: { target: 'hpi', label: 'location on palm of hand' } },
                    { text: "Over Joint", noteTag: { target: 'hpi', label: 'location over a joint' } },
                    { text: "Black Eschar", noteTag: { target: 'hpi', label: 'black eschar' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "red flags" },
                    { text: "Fever", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "Rapid progression", noteTag: { target: 'hpi', label: 'rapid progression' } },
                    { text: "Cellulitis", noteTag: { target: 'pe', findingKey: 'noLesions', abnormalKey: 'cellulitis' } },
                    { text: "Indwelling medical device", noteTag: { target: 'hpi', label: 'indwelling medical device' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], modifier: 'prepare informed consent, timeout, I&D set-up if provider requests', planInstructions: ['informed consent, timeout, and I and D set-up prepared at provider request'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['abscess', 'epidermal cyst', 'septic joint', 'hidradenitis suppurativa'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                text: 'Pilonidal abscesses (over the tail bone) can be much larger than they appear and should be referred to a privileged provider for evaluation. Systemic inflammatory response syndrome (SIRS) criteria, fever, black eschar, rapid progression over hours, and worsening on oral antibiotics are signs of a more significant infection that may require hospitalization. Hand infection, infection over a joint, indwelling medical device, and associated cellulitis increases the risks of serious complications.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Fluctuant mass", noteTag: { target: 'hpi', label: 'fluctuant mass' } },
                    { text: "Multiple abscesses", noteTag: { target: 'hpi', label: 'multiple abscesses' } },
                    { text: "Drained abscess > 5cm diameter", noteTag: { target: 'hpi', label: 'drained abscess > 5 cm diameter' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[1], modifier: 'prepare informed consent, timeout, I&D set-up if provider requests', planInstructions: ['informed consent, timeout, and I and D set-up prepared at provider request'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['abscess', 'carbuncle', 'Staphylococcal '],
                                text: 'An abscess should be drained to allow it to heal, and an abscess with a diameter of greater than five cm will need to be packed. Military population is at risk for community transmission of staphylococcus aureus and should be evaluated for the addition of antibiotic therapy.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['abscess', 'furuncle', 'carbuncle'],
                                text: 'prior to abscess formation, the skin normally becomes indurated from the inflammation. The skin appears to be warm, red, and tender with a hard area where the inflammation is present. Treatment is minor care. An abscess may form within a couple of days requiring further treatment. Apply a moist, warm compress over the area for 20 minutes every four hours. It will increase blood flow to the area allowing the Soldier’s immune system to fight the infection. Instruct the Soldier to return to the clinic after the abscess forms for drainage. Return sooner if symptoms worsen (fevers, chills, increased pain or redness, red streaks, increased swelling, or re-accumulation of pus if it has already drained).',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Apply a warm moist compress over the abscess for 20 minutes every four hours. RTC for worsening symptoms (fever/chills, re-accumulation of pus, increased pain/redness, red streaks, or increased swelling), new symptoms, if not improving within 3 days.'
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-10",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Eye Pain", noteTag: { target: 'hpi', label: 'eye pain' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red Flag" },
                    { text: "Burns", noteTag: { target: 'pe', findingKey: 'skinIntact', abnormalKey: 'burn' } },
                    { text: "Eczema", noteTag: { target: 'hpi', label: 'eczema' } },
                    { text: "Severe pain", noteTag: { target: 'hpi', label: 'severe pain' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['keratitis', 'HSV-1'],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                text: 'HSV-1 infection can occur at any mucosal or skin site. Although rare, eye infection with HSV causes keratitis. Eczema and burns result in breaks in the skin\'s natural protective barrier increasing the risk of spreading the HSV infection to these areas.'
                            }
                        ],
                        disposition: [Disposition[0]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['viral infection', 'cold sore', 'bacterial infection'],
                                text: 'Elevated temperature, sore throat, sores on the hand, and moderate to severe pain increase the chance of an alternative viral infection or initial infection requiring further evaluation and possible systemic antiviral therapy. Pustules and yellow, honeycomb crusting suggest a bacterial infection requiring further evaluation.'
                            }
                        ],
                        next: 2,
                        selectAll: false
                    }
                ],
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Sore throat", noteTag: { target: 'hpi', label: 'sore throat' } },
                    { text: "Hand sore", noteTag: { target: 'hpi', label: 'hand sore' } },
                    { text: "Pustule, yellow crusting", noteTag: [{ target: 'pe', findingKey: 'noLesions', abnormalKey: 'lesionSpecify' }, { target: 'pe', findingKey: 'smoothSurface', abnormalKey: 'crusting' }] }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['fever blister (cold sore)'],
                                text: 'instruct Soldier on contagious nature of HSV-1, cold sores. When symptomatic or cold sores are present, the Soldier is very contagious, and the virus is spread through direct contact. Instruct the Soldier to avoid sharing drinks or kissing anyone until after it has resolved. Provide docosanol (Abreva) topical ointment to be applied to the cold sore five times a day or two doses of valacyclovir 2g 12 hours apart. Return to clinic if symptoms are worsening, new symptoms develop, or it is not improved within 10 days.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Counsel the Soldier on the contagious nature of the virus and to avoid sharing a drink or kissing anyone till it has resolved. Provide doconasol topical ointment (1st line) to be applied 5 x per day till cold sore is healed or valacyclovir (2nd line). RTC if symptoms worsen, new symptoms develop, or it is not improved within 10 days',
                                    ancillaryFind: [{ type: 'med', modifier: 'doconasol topical ointment' }],
                                    medFind: [medList[43]]

                                }
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-11",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "SIRS criteria", noteTag: { target: 'hpi', label: 'meets SIRS criteria' } },
                    { text: "Animal Bite, Scratch", noteTag: { target: 'hpi', label: 'animal bite or scratch' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: 'red flags' },
                    { text: 'fever', noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: 'red streaks', noteTag: { target: 'hpi', label: 'red streaks' } },
                    { text: 'oozing fluid', noteTag: { target: 'hpi', label: 'oozing fluid' } },
                    { text: 'tetanus risk', noteTag: { target: 'hpi', label: 'tetanus risk' } },
                    { text: 'high risk wound', noteTag: { target: 'hpi', label: 'high-risk wound' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['SIRS', 'bacterial infection', 'tetanus risk'],
                                text: 'Systemic Inflammatory Response Syndrome (SIRS) criteria includes two of the following: heart rate over 90 bpm, respiratory rate over 20, Temp >100.4 or <96.8° F, or WBC >12,000 cells. SIRS criteria with a source of infection is sepsis and requires prompt treatment. Fever, red streaks, and oozing wounds indicate an infection that requires further evaluation and treatment. Puncture wounds, avulsions, from crushing or burns, and wounds contaminated with dirt, saliva, or feces require tetanus immunization if not given within last five years. Clean wounds require tetanus immunization if not given within last 10 years. High risk wounds increase the risk of complications. Bite wounds have a risk of infection. Lacerations over a joint, on the face, or on the hand or foot have a higher risk of complication from the laceration.'
                            }
                        ],
                        disposition: [Disposition[0]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ],
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: 'Erythema > 1 inch', noteTag: { target: 'pe', findingKey: 'noRashes', abnormalKey: 'erythema' } },
                    { text: 'increased warmth', noteTag: { target: 'pe', findingKey: 'noWarmth', abnormalKey: 'warmth' } },
                    { text: 'increased tenderness', noteTag: { target: 'hpi', label: 'increased tenderness' } },
                    { text: 'laceration', noteTag: { target: 'pe', findingKey: 'noLesions', abnormalKey: 'woundSpecify' } },
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['infection'],
                                text: 'Erythema, warmth, and increased tenderness are signs of inflammation or an early infection that requires further evaluation. A laceration needs to be evaluated to determine if it needs to be closed.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Gently wash the affected area with soap and water. If there is a laceration, irrigate inside the laceration using a syringe with jets of sterile saline. While washing and irrigating the wound, ensure that all foreign material has been removed from the wound.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['abrasion'],
                                text: 'cover the abrasion with an antibacterial ointment. Provide the ointment for the Soldier to apply to the abrasion twice a day. Cover the abrasion with a protective, non-stick sterile dressing and have the Soldier change the dressing daily or when saturated with fluid. Keep the area clean and dry.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Wash the area with soap and water. Ensure the area is thoroughly irrigated and all foreign material has been removed. Cover the area with an antibiotic ointment and sterile dressing. Provide materials for wound care. Counsel the Soldier on how to take care of the wound. RTC for increasing redness, bad smell, thick discharge, increasing tenderness, or other concerns.',
                                    medFind: [medList[7]]
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['laceration'],
                                text: 'if the edges of the wound can be brought together easily, bleeding is controlled, and there are no signs of infection, minor-care is appropriate. Steri-strips may be applied to keep the skin edges together. If it is a laceration, return to clinic in 24-48 hours for re-evaluation. Otherwise, return to clinic for increasing redness, bad smell, thick discharge, increasing tenderness, or other concerns to include the edges becoming separated.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Wash the area with soap and water. Ensure the area is thoroughly irrigated and all foreign material has been removed. Cover the area with an antibiotic ointment and sterile dressing. Provide materials for wound care. Counsel the Soldier on how to take care of the wound. RTC for increasing redness, bad smell, thick discharge, increasing tenderness, or other concerns.',
                                    ancillaryFind: [{ type: 'protocol', modifier: 'steri-strips' }],
                                    medFind: [medList[7]]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-12",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Fever", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "Pus/redness/swelling", noteTag: { target: 'hpi', label: 'pus, redness, or swelling at the suture site' } }
                ],
                answerOptions: []
            },
            {
                text: "Red Flags?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['infection'],
                                text: 'Fever, pus, or redness and swelling at the suture location can be a sign of a secondary infection. Refer the patient to the supervising privileged provider for further evaluation and treatment.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ],
            },
            {
                text: "Incomplete closure?",
                type: "choice",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['incomplete closure'],
                                text: 'Incomplete closure should be referred to the AEM to determine the next step in wound care.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [{ ...Disposition[2], modifier: 'remove sutures. ensure the same number of sutures are removed that were placed', planInstructions: ['sutures removed, count matched the number placed'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'varies depending on the site of the laceration/site of repair. Suture should be removed when: The wound has healed (within 5 to 10 days). The suture line is clean. No purulent drainage, redness, or swelling is present. Document the appearance of the wound (sutured laceration) and number and type of sutures removed. Provide bacitracin if wound edges are still healing. Counsel the patient on wearing sunscreen and sensitivity of the scar to the sun with resulting hyperpigmentation for the first year.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'bacitracin for the scar. protect the scar from the sun. Wear sunscreen for three months to protect from discoloration. Source: up-to-date',
                                    medFind: [medList[7]],
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-13",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Airway Swelling", noteTag: { target: 'hpi', label: 'airway swelling' } },
                    { text: "Wheezing", noteTag: { target: 'pe', findingKey: 'noWheezes', abnormalKey: 'wheezing' } },
                    { text: "Anaphylaxis", noteTag: { target: 'hpi', label: 'anaphylaxis' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red Flags" },
                    { text: "Blistering", noteTag: { target: 'hpi', label: 'blistering' } },
                    { text: "Oral involvement", noteTag: { target: 'hpi', label: 'oral involvement' } },
                    { text: "Petechiae", noteTag: { target: 'pe', findingKey: 'noRashes', abnormalKey: 'petechiae' } },
                    { text: "Fever", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems. NOTE: If a medication is causing the symptoms, the Soldier may need to be evaluated by a provider to find an alternative medication as needed.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['allergic reaction', 'anaphylaxis', 'vasculitis'],
                                text: 'An allergic reaction can include swelling within the airway, wheezing and breathing problems, to anaphylaxis. Immediate stabilization and treatment is required. Blistering over the body and oral involvement are signs of a more serious drug reaction. Petechial rash and fever are signs of vasculitis (palpable purpura).'
                            }
                        ],
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: 'action placeholder'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "No new medication within 2 weeks", noteTag: { target: 'hpi', label: 'no new medication started within 2 weeks' } },
                    { text: "Itchy rash with other symptoms", noteTag: { target: 'hpi', label: 'itchy rash with other symptoms' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['medication induced rash'],
                                text: 'If the Soldier has not started a medication within the last two weeks, then the rash may not be from a medication. Further evaluation by the AEM is required. Itchy rash (likely hives) with other symptoms needs to be seen by the AEM for evaluation of a more serious reaction.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['hives (urticaria)'],
                                text: 'caused by the release of histamine from mast cells often related to an allergic reaction and present with circumscribed, raised, red rash with central pallor that moves around. Treatment is avoidance of the irritating substance, if it can be identified. Diphenhydramine at bedtime can help with the symptoms and allow the Soldier to sleep. Provide up to a three day course of the medication.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Hives are common. Counsel to avoid offending agent. Discuss with AEM and notiy prescribing provider. Provide benadryl three times a day for 3 days. RTC for worsening symptoms, development of new symptoms, or other concerns',
                                    medFind: [medList[14]],
                                    specLim: ['avoidance of offending agent', 'use latex free gloves or moisturizing soap']
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['irritant contact dermatitis'],
                                text: 'presents with burning, redness, and may progress to fissures of the skin. Treatment is with avoidance of the irritating substance. Skin lotion to help the skin retain moisture and heal. Hydrocortisone ointment PRN inflammation',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'should be treated with avoidance and skin moisturizing lotiion or cetaphil body wash with the addition of hydrocortisone ointment three times a day if needed for 1-2 weeks. RTC for worsening symptoms, development of new symptoms, or other concerns',
                                    medFind: [medList[21]],
                                    ancillaryFind: [
                                        { type: 'med', modifier: 'moisturizing lotion' },
                                        { type: 'med', modifier: 'cetaphil body wash' },
                                    ],
                                    specLim: ['avoidance of offending agent', 'use latex free gloves or moisturizing soap']

                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['allergic contact dermatitis'],
                                text: 'presents with red, itchy well demarcated area with vesicles, bumps, or scaly skin. Treatment is with avoidance of the irritating substance. Hydrocortisone cream or burrow’s solution compresses can help with the irritation and itching. RTC for worsening symptoms, development of new symptoms, or other concerns',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Hives are common. Counsel to avoid offending agent. Discuss with AEM and notiy prescribing provider. Provide benadryl three times a day for 3 days',
                                    medFind: [medList[21], medList[5]],
                                    specLim: ['avoidance of offending agent', 'use latex free gloves or moisturizing soap']

                                }
                            },
                            {
                                type: 'mcp',
                                ddx: ['medication-induced'],
                                text: 'if a medication is causing the symptoms, the Soldier may need to be evaluated by a provider to find an alternative medication as needed.'
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-14",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Trouble Breathing", noteTag: { target: 'hpi', label: 'difficulty breathing' } },
                    { text: "AMS, Drowsy", noteTag: { target: 'pe', findingKey: 'aoX4', abnormalKey: 'confused' } },
                    { text: "High Risk Location", noteTag: { target: 'hpi', label: 'burn in a high-risk location' } },
                    { text: "Circumferential Burn", noteTag: { target: 'pe', findingKey: 'skinIntact', abnormalKey: 'burn' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags present" },
                    { text: "Deep 2nd and 3rd degree", noteTag: { target: 'hpi', label: 'deep second- or third-degree burn' } },
                    { text: "> 10% of body", noteTag: { target: 'hpi', label: 'burn over >10% of body surface area' } },
                    { text: "Trauma", noteTag: { target: 'hpi', label: 'associated trauma' } },
                    { text: "Severe pain", noteTag: { target: 'hpi', label: 'severe pain' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], modifier: 'provide emergency resuscitation before transport', planInstructions: ['emergency resuscitation provided prior to transport'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['smoke inhalation', 'compromised airway'],
                                text: 'A Soldier with any potential for airway involvement or smoke inhalation causing symptoms should be immediately transported to the nearest qualified or privileged provider. High risk locations for burns include the head, neck, hand, feet, female breast, genitalia, perineum, major joints, and circumferential burns and should be evaluated for referral to a burn center. Partial thickness burns >10% of body surface area, chemical burns, full thickness burns, electrical burns, and burns with associated trauma have a higher risk and should also be evaluated for a burn center. Deep partial thickness (second degree) is painful to pressure only, appear waxy or wet, and do not blanch with pressure. They typically heal within two months.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Second degree burn", noteTag: { target: 'hpi', label: 'second-degree burn' } },
                    { text: "Secondary infection", noteTag: { target: 'hpi', label: 'signs of secondary infection' } },
                    { text: "Sunburn >25% of body", noteTag: { target: 'hpi', label: 'sunburn over >25% of body surface area' } },
                    { text: "Exhaustion", noteTag: { target: 'hpi', label: 'exhaustion' } },
                    { text: "Unable to perform duties", noteTag: { target: 'hpi', label: 'unable to perform duties' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['limited partial thickness burns', 'secondary infection', 'heat injury'],
                                text: 'Limited partial thickness (second degree) burns present with red, painful skin that may weep and blisters within 24 hours. These burns typically heal within three weeks but require additional management due to risk of secondary infection. Secondary infection (warmth, thick discharge, smell, increasing redness) is a potential complication that should be referred to the AEM. Sunburn of greater than 25% of the Soldier’s body surface area or symptoms of exhaustion should be evaluated for a heat injury.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'superficial burns only include the epidermal layer of skin. They are red and painful but do not blister. The pain and redness typically resolves within three days, and they heal without scarring. Apply cold packs to the affected area as needed for comfort. Leave the area uncovered. Provide acetaminophen or ibuprofen as needed for pain. For sunburn, instruct the Soldier on the importance of using sunscreen, reapplying it every hour, and risks of cancer with repetitive sun damage to the skin. May recommend OTC aloe vera for additional pain relief. Return to clinic for worsening symptoms, new symptoms, or if not improving within three days',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Apply cool compresses. Provide ibuprofen or acetaminophen as needed for pain. Keep the area clean and uncovered. May recommend aloe vera for additional pain relief. RTC for worsening symptoms, new symptoms, if not improving within 3 days.',
                                    ancillaryFind: [
                                        { type: 'protocol', modifier: 'cool compress' },
                                        { type: 'med', modifier: 'aloe vera' },
                                    ],
                                    medFind: [medList[23], medList[0]]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-15",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Fever/malaise", noteTag: [{ target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' }, { target: 'hpi', label: 'malaise' }] },
                    { text: "Epidermal sloughing", noteTag: { target: 'hpi', label: 'epidermal sloughing' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Flu like symptoms", noteTag: { target: 'hpi', label: 'flu-like symptoms' } },
                    { text: "Painful erythematous macules", noteTag: { target: 'pe', findingKey: 'noRashes', abnormalKey: 'erythema' } },
                    { text: "Trauma", noteTag: { target: 'hpi', label: 'trauma' } },
                    { text: "Exposure to new medications", noteTag: { target: 'hpi', label: 'exposure to new medications' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'Serious skin conditions can present with blisters. Fever, malaise, and epidermal sloughing are signs of a more serious medical condition.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Large open blister", noteTag: { target: 'hpi', label: 'large open blister' } },
                    { text: "Erythema or other signs of infection", noteTag: { target: 'pe', findingKey: 'noRashes', abnormalKey: 'erythema' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['infection'],
                                text: 'Large open and infected blisters can become serious health hazards and should be referred to the AEM for further evaluation and treatment.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['unruptured blister on foot'],
                                text: 'wash area with antibacterial soap. Cover a large area of surrounding undamaged skin and the treated blister with a protective dressing of moleskin with a hole in the middle cut out for the blister. An adhesive solution such as tincture of benzoin or a surgical adhesive to the skin around the blister to improve the adhesion of the moleskin. Have the Soldier return to the clinic after the blister ruptures',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Wash area with povidone-iodine and apply an antibacterial ointment to the blister only. Cover a large area of surrounding undamaged skin and the treated blister with a protective dressing of moleskin between treatments. An adhesive solution such as tincture of benzoin or a surgical adhesive may be applied to the skin around the blister to improve the adheasion of the moleskin. Wear two pairs of socks when wearing combat boots (a thin pair of nonabsorbent, non-cotton socks under the boot socks) and to check for proper fit of boots.',
                                    ancillaryFind: [{ type: 'protocol', modifier: 'povidone-idone wash' }],
                                    medFind: [medList[7]]
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['rupture blister on foot'],
                                text: 'clean the skin with povidone-iodine. Remove the dead skin with sterile scissors. If sterile instruments are not available or personnel have not been taught to perform the procedure, skip this step. Wash area with povidone-iodine and apply an antibacterial ointment to the blister only. Cover a large area of surrounding undamaged skin and the treated blister with a protective dressing of moleskin between treatments. An adhesive solution such as tincture of benzoin may be applied to the skin around the blister to improve the adhesion of the moleskin. Reevaluate the Soldier every 24 hours.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Wash area with povidone-iodine and apply an antibacterial ointment to the blister only. Cover a large area of surrounding undamaged skin and the treated blister with a protective dressing of moleskin between treatments. An adhesive solution such as tincture of benzoin or a surgical adhesive may be applied to the skin around the blister to improve the adheasion of the moleskin. Wear two pairs of socks when wearing combat boots (a thin pair of nonabsorbent, non-cotton socks under the boot socks) and to check for proper fit of boots.',
                                    ancillaryFind: [{ type: 'protocol', modifier: 'povidone-idone wash' }],
                                    medFind: [medList[7]]

                                }
                            },
                            {
                                type: 'dmp',
                                text: 'Instruct the Soldier to wear two pairs of socks when wearing combat boots (a thin pair of nonabsorbent, non-cotton socks under the boot socks) and to check for proper fit of boots. Instruct the Soldier to return for further evaluation if: the protective dressing begins to come off, develops blisters that make wearing shoes or boots difficult, significant pain, or signs of infection develop.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Instruct the patient to return for further evaluation if: the protective dressing begins to come off. He/She develops blisters that make wearing shoes or boots impossible. He/She is disabled by pain. He/She has signs of infection. The patient should be reevaluated every 24 hours.'
                                }
                            },
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-16",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Foot Exam",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags" },
                    { text: "Diabetes mellitus", noteTag: { target: 'hpi', label: 'diabetes mellitus' } },
                    { text: "Decreased peripheral sensation to light touch", noteTag: { target: 'pe', findingKey: 'intactToLightTouch', abnormalKey: 'decreasedSensationSpecify' } },
                    { text: "Lesion freely bleeds with paring", noteTag: { target: 'hpi', label: 'lesion freely bleeds with paring' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                text: 'Diabetes mellitus or a decreased peripheral sensation increases the risk to the Soldier with a peripheral wound; so, evaluation and treatment of a corn should be referred to a privileged provider.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Plantar wart", noteTag: { target: 'hpi', label: 'plantar wart' } },
                    { text: "Interfere with normal duty", noteTag: { target: 'hpi', label: 'interferes with normal duty' } },
                    { text: "Bunion", noteTag: { target: 'hpi', label: 'bunion' } },
                    { text: "Mallet or hammer toe", noteTag: { target: 'hpi', label: 'mallet or hammer toe' } },
                    { text: "Decreased toe motion", noteTag: { target: 'pe', findingKey: 'normalRom', abnormalKey: 'limitedRom' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['plantar warts', 'bunions'],
                                text: 'Plantar warts require additional treatment. Warts disrupt the normal skin markings, so skin lines are not evident and have several dark specks within middle of the wart. One treatment option is using liquid nitrogen to freeze the wart in the clinic. An order from a privileged provider is required prior to treating with liquid nitrogen. Bunions are located on the medial side of the base of the first metacarpal with the big toe deviated inward. Bunions may need to be referred to podiatry.',
                                ancillaryFind: [{ type: 'protocol', modifier: 'cryotherapy with liquid nitrogen (provider order required)' }, { type: 'refer', modifier: 'consider referral to podiatry for bunions' }]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['corns'],
                                text: 'soak the Soldier’s foot in warm water for 20 minutes. Paring down a callous/corn: the performing medic must have training in the procedure and have the training documented. After the risks and benefits of the procedure have been explained to the Soldier, Soldier has signed the consent form, and a final timeout has been performed, pare down the callous or corn with a scalpel blade. Reduce the hard skin until the lesion is flexible, or the Soldier can stand/bear weight without discomfort. Do not remove skin to the point of bleeding. Instruct the Soldier on weekly self-debridement. Minor-care can be given using a pumice stone. Refer to AEM if special insole is needed to be constructed for the Soldier’s shoe. Instruct the Soldier to return if the symptoms are worsening, new symptoms develop, or the minor-care protocol does not resolve the symptoms.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'as above. RTC if symptoms are worsening, new symptoms developing, or symptoms are not controlled with the MCP'
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-17",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Perform a Skin Exam",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Bleeding", noteTag: { target: 'hpi', label: 'bleeding' } },
                    { text: "Sensitive area", noteTag: { target: 'hpi', label: 'wart in a sensitive area' } },
                    { text: "> 10 warts", noteTag: { target: 'hpi', label: 'more than 10 warts' } },
                    { text: "Upcoming mission limiting treatment", noteTag: { target: 'hpi', label: 'upcoming mission limiting treatment' } },
                    { text: "Signs of infection or inflammation", noteTag: { target: 'hpi', label: 'signs of infection or inflammation around the wart' } },
                    { text: "Treatment > 12 weeks", noteTag: { target: 'hpi', label: 'treatment exceeding 12 weeks' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Bleeding may indicate that the lesion is something other than a wart and requires further evaluation. Higher risk locations include the face, breast, perineum, anus, and genital regions. Greater than 10 lesions will require multiple repeat visits and other treatment options can be considered. If treatment would limit or prevent the Soldier from conducting an upcoming mission/task, refer to the supervising privileged provider to determine the best timing of treatment. If signs of an infection or inflammation are present around the wart, refer to the supervising privileged provider for treatment.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "> 3 warts", noteTag: { target: 'hpi', label: 'more than 3 warts' } },
                    { text: "Treatment > 4 weeks", noteTag: { target: 'hpi', label: 'treatment exceeding 4 weeks' } },
                    { text: "Medic not trained on procedure" },
                    { text: "Complication from prior treatment", noteTag: { target: 'hpi', label: 'complication from prior treatment' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['3+ warts'],
                                text: 'More than three warts will likely require a follow-up visit. AEM should see the Soldier if he or she returns for complications of the wart treatment or a repeat treatment.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'discuss the Soldier and your treatment plan with the AEM and obtain the supervising privileged provider approval prior to starting treatment. Medic must be trained and have had his or her procedure competency validated prior to performing a procedure. All procedures will be directly supervised. Discuss the treatment options and their risks, benefits, and alternative that warts will often go away without treatment after several years with the Soldier. After the consent has been obtained and procedure approved by the supervising privileged provider, perform a final timeout. Clean the wart and surrounding skin. Pare down the callous over the wart but not to the point of bleeding or pain. Then apply the treatment option that the Soldier chose. Treatment options include salicylic acid, cryotherapy, or a combination of both. Cryotherapy includes two freeze thaw cycles that cover the wart and two mm around the wart that takes 30-60 seconds to thaw. Instruct the Soldier that a blister, loss of skin pigmentation to the area, and pain may develop over the site. Salicylic acid may be applied to the wart after freezing and covered with a bandage or without freezing and covered with tape. Soldier can reapply salicylic acid and replace the tape or bandage every two days. Soldier should return in two weeks for re-evaluation and retreatment if needed. It is common for warts to require ongoing treatment for up to 12 weeks. Return earlier if new symptoms or complications from the treatment develop.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Obtain approval for treatment from AEM. Counsel the Soldier on options, risks, and course of treatment. Salicylic acid is reapplied daily if using a bandage or every 2 days if using tape. RTC if new symptoms develop or in 2 weeks for next treatment.',
                                    ancillaryFind: [{ type: 'protocol', modifier: ' Consent and final Timeout. Clean area and pare down built-up skin.' }, { type: 'protocol', modifier: 'Cryotherapy - 2 freeze thaw cycles, freezes the wart and 2mm around it with a 30-60 seconds to thaw and/or salicylic acid.' }]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "J-18",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Red Streaks up Foot", noteTag: { target: 'hpi', label: 'red streaks up the foot' } },
                    { text: "Gangrene", noteTag: { target: 'hpi', label: 'gangrene' } },
                    { text: "Black Eschar", noteTag: { target: 'hpi', label: 'black eschar' } }
                ],
                answerOptions: []
            },
            {
                text: "Skin Exam",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red flags present" },
                    { text: "Cellulitis", noteTag: { target: 'pe', findingKey: 'noLesions', abnormalKey: 'cellulitis' } },
                    { text: "Immunocompromised", noteTag: { target: 'hpi', label: 'immunocompromised' } },
                    { text: "Diabetic", noteTag: { target: 'hpi', label: 'diabetic' } },
                    { text: "Severe infection", noteTag: { target: 'hpi', label: 'severe infection' } },
                    { text: "Recurrent ingrown nail", noteTag: { target: 'hpi', label: 'recurrent ingrown toenail' } },
                    { text: "Severe pain, limping", noteTag: { target: 'hpi', label: 'severe pain and limping' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['cellulitis', 'diabetes', 'severe infection', 'ingrown nail'],
                                text: 'Severe lesions are characterized with signs of spreading infection to include red streaks, cellulitis, or ingrown toenails along both nail folds. Red flags, cellulitis, diabetes, and immunocompromised may indicate or increase the risk of a more severe infection requiring antibiotics. Recurrent ingrown toenails need to be evaluated by the supervising privileged provider to determine if permanent nail ablation is required.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Moderate infection", noteTag: { target: 'hpi', label: 'moderate infection' } },
                    { text: "Limitations to duty", noteTag: { target: 'hpi', label: 'limitations to duty' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['ingrown nail', 'cellulitis'],
                                text: 'Moderate lesions are characterized with substantial erythema and pus. Toenail removal (partial or complete) requires an order for the procedure by a privileged provider. Task must be trained, validated, and documented with the competency assessment file for a medic to be able to perform it. After toenail removal (partial or complete), have the Soldier return in three days to evaluate for healing and for spicule reformation with nail regrowth.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['ingrown nail'],
                                text: 'mild lesions can be treated with conservative measures. Signs include minimal to moderate discomfort, some redness, and no discharge or pus. Educate the Soldier on not cutting the toenail below the lateral fold, allowing the toenail to grow out past the lateral fold before trimming, and importance of well-fitting shoes. Poorly fitting shoes can predispose the Soldier to ingrown toenails. Soak the affected foot in warm, soapy water for 15 minutes three times per day. While the foot is soaking, push the nail fold away from the nail. After soaking and drying the area, place a piece of cotton or dental floss under the lateral edge of the nail to separate it from the nail fold. Hydrocortisone cream 1% can also be applied to the inflamed area after each soaking to further decrease inflammation. Consider duty limitation for up to three days as needed. Return to clinic in one week if still having symptoms or sooner if symptoms are worsening to include spreading or increasing redness, formation of pus or discharge, or increasing discomfort.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Educate the Soldier on proper trimming of toenail, allowing toenail to grouw out, and proper fitting shoes. Soak foot in warm, soapy water for 15 minutes 3x/day. Place cotton piece or dental floss under lateral nail to separate from nail fold. Apply hydrocortisone cream 1% to dry inflamed area after soaks. Consider duty limitations for up to 3 days as needed. RTC if symptoms are worsening or symptoms are not improved after 1 week.',
                                    medFind: [medList[21]],
                                    specLim: ['No running, rucking, or jumping', 'Walk at own pace/distance']
                                },

                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "K-1",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Altered mental status", noteTag: { target: 'pe', findingKey: 'aoX4', abnormalKey: 'confused' } },
                    { text: "Abnormal vital signs" }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Patient appears confused, delirious, or unresponsive", noteTag: { target: 'pe', findingKey: 'aoX4', abnormalKey: 'confused' } },
                    { text: "Dry skin", noteTag: { target: 'hpi', label: 'dry skin (absence of sweating)' } },
                    { text: "Temperature > 103°F", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: 'Ice sheets/douse the patient with water. Start an IV as ordered by doctor or PA. Monitor rectal body temperature. Transport to emergency treatment area.',
                                planInstructions: ['active cooling with ice sheets or water', 'IV started as ordered by the provider', 'rectal temperature monitored', 'transported to the emergency treatment area']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['heat stroke', ''],
                                text: 'A “yes” response to any of the questions may indicate heatstroke with a breakdown of the body’s heat regulating mechanism. Heatstroke is characterized by high body temperature (>103°F), altered mental status (i.e., confusion, delirium, syncope and/or coma) and, in most cases, an absence of sweating. This condition has a high mortality rate and is a MEDICAL EMERGENCY. Lowering the body temperature is the most important treatment. Placing icepacks/ice sheets in the groin, arm pits and behind the neck, along with ice sheets under and on top the Soldier allows for rapid cooling. An alternative is dousing the Soldier with water and gently fanning to allow for evaporative cooling. Start an intravenous infusion. Monitor the Soldier’s body (rectal) temperature. Transport to an emergency treatment location if available.',
                                ancillaryFind: [
                                    { type: 'protocol', modifier: 'rectal temperature' },
                                    { type: 'protocol', modifier: 'obtain IV access' },
                                    { type: 'protocol', modifier: 'active cooling protocol' },
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Is the patient sweating profusely; do they complain of headache, weakness, dizziness, and/or nausea", noteTag: [{ target: 'pe', findingKey: 'skinDry', abnormalKey: 'diaphoretic' }, { target: 'hpi', label: 'headache, weakness, dizziness, or nausea' }] },
                    { text: "Is the patient complaining of painful cramps of the extremities and/or abdominal muscles and is their body temperature normal", noteTag: { target: 'hpi', label: 'painful muscle cramps of the extremities or abdomen with a normal body temperature' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['heat exhaustion'],
                                text: 'A “yes” response to questions may indicate heat exhaustion which occurs as a result of an excessive loss of water and salt from the body. The syndrome is characterized by profuse perspiration, pallor, and perhaps low blood pressure. The mortality rate from this disorder, if treated, is extremely low. Moving the Soldier to a cool area for rest and the administration of fluids (orally or intravenous infusion, depending on severity of symptoms) will result in prompt recovery. Untreated heat exhaustion may progress to heatstroke.',
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['mild heat injury'],
                                text: 'COOL: place the Soldier in a cool or shaded place. HYDRATE: give the Soldier at least one liter of cool water to drink in the first 30 minutes and then at least one liter of water per hour the next two hours. Advise the Soldier to decrease their activity for the next 24 hours. REASSESS: if the Soldier’s symptoms do not begin to resolve themselves within 30 minutes, if they get worse, or if the Soldier’s temperature exceeds 100.3° F, refer the Soldier to the supervising privileged provider.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'COOL: place the Soldier in a cool or shaded place. HYDRATE: Give the Soldier at least one liter of cool water to drink in the first 30 minutes and then at least one liter of water per hour the next 2 hours. Advise the Soldier to decrease his activity for the next 24 hours. REASSESS: If the Soldier\'s symptoms do not begin to resolve themselves within 30 minutes, if they get worse, or if the Soldier\'s temperature exceeds 101°F'
                                }
                            }
                        ],
                        disposition: [Disposition[2]],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "K-2",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "T< 96° F", noteTag: { target: 'hpi', label: 'core temperature below 96°F' } },
                    { text: "Altered Mental Status", noteTag: { target: 'pe', findingKey: 'aoX4', abnormalKey: 'confused' } },
                    { text: "Abnormal Vital Signs" },
                    { text: "Frostbite", noteTag: { target: 'pe', findingKey: 'skinIntact', abnormalKey: 'frostbite' } },
                    { text: "Trauma", noteTag: { target: 'hpi', label: 'trauma' } }
                ],
                answerOptions: []
            },
            {
                text: "Rectal Temp",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red Flags" },
                    { text: "Neurologic Symptoms", noteTag: { target: 'hpi', label: 'neurologic symptoms' } },
                    { text: "Infection", noteTag: { target: 'hpi', label: 'signs of infection' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: 'support ABCs. IVs. transport horizontal on stretcher. start warming.',
                                planInstructions: ['ABCs supported', 'IV access established', 'transported horizontal on a stretcher', 'warming started']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['hypothermia', 'head injury', 'frostbite'],
                                text: 'Mild hypothermia presents with body temperature 90-95°F, normal mental status, tachycardia, tachypnea, and shivering. Moderate hypothermia presents with body temperature 82-90° F, lethargy, bradycardia with arrhythmias, and hypoventilation without shivering. Severe hypothermia presents with body temperature <82° F, coma, asystole, and apnea so that the Soldier may appear dead but resuscitation is still possible. Note any discrepancy between the extent of an abnormal vital sign and the degree of hypothermia may represent an underlying alternate cause for the vital sign abnormality like a head injury for confusion or hypovolemia for tachycardia. Frostbite may appear white or grayish-yellow and be hard or waxy to the touch. Support the Soldier’s airway, breathing, circulation, start two large bore IVs with warmed fluids, remove wet clothes, use body heat, blankets, and space/hypothermia blanket to rewarm, and transport horizontally.',
                                ancillaryFind: [
                                    { type: 'protocol', modifier: 'obtain IV access' },
                                    { type: 'protocol', modifier: 'active warming protocols' },
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "H/O psych meds or narcotics", noteTag: { target: 'hpi', label: 'history of psychiatric medication or narcotic use' } },
                    { text: "H/O alcohol abuse", noteTag: { target: 'hpi', label: 'history of alcohol abuse' } },
                    { text: "Severe Pain", noteTag: { target: 'hpi', label: 'severe pain' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['opioid use', 'behavioral health medication use', 'alcohol use'],
                                text: 'Symptoms of hypothermia with a normal temperature suggests an alternative diagnosis. Opioids, behavioral health medications, and alcohol can include medications for anxiety, depression, antipsychotics can impair thermoregulation. Severe pain associated with a nonfreezing cold injury requires further evaluation and management'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 4,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Immersion Foot?",
                type: "choice",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                type: "OTHER",
                                text: "Screen Immersion Foot K-3",
                                screenRefs: [{ id: 'K-3', label: 'Immersion Foot' }]
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['immersion foot', 'non-freezing cold injury'],
                                text: 'See protocol K-3 for immersion foot. Immersion foot usually results when the skin is exposed to wet, cold foot gear or from immersion at temperatures from 32° F to 59° F for over two to three days (nonfreezing cold injury (NFCI) or immersion foot) and presents with a white, wrinkled, numb, painless extremity.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['cold without criteria for hypothermia'],
                                text: 'move Soldier to warm area. Remove wet clothing. Rewarm through utilizing body heat and space/hypothermia blanket. Do not place numb area by heat source (risk of burns).',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'move to warm area, remove wet clothes, and rewarm through body heat and space/hypothermia blanket. Monitor closely and elevate care if not improving within 30 minutes.'
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "K-3",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Gangrene/Necrosis", noteTag: { target: 'hpi', label: 'gangrene or necrosis' } },
                    { text: "Hemorrhagic Blisters", noteTag: { target: 'hpi', label: 'hemorrhagic blisters' } },
                    { text: "Hypothermia", noteTag: { target: 'hpi', label: 'hypothermia' } },
                    { text: "Frostbite", noteTag: { target: 'pe', findingKey: 'skinIntact', abnormalKey: 'frostbite' } },
                    { text: "Trauma", noteTag: { target: 'hpi', label: 'trauma' } }
                ],
                answerOptions: []
            },
            {
                text: "Extremity Exam",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red Flags" },
                    { text: "Severe pain", noteTag: { target: 'hpi', label: 'severe pain' } },
                    { text: "Signs of infection", noteTag: { target: 'hpi', label: 'signs of infection' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: 'remove wet clothes. rewarm the soldier if hypothermic',
                                planInstructions: ['wet clothing removed', 'rewarming started for hypothermia']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['frostbite', 'hypothermia', 'gangrene', 'infection'],
                                text: 'Frostbite, hypothermia, and signs of gangrene represent a serious medical condition that requires prompt treatment. Severe pain or signs of an infection (fever, red streaks, or swollen glands) require further evaluation by a privileged provider. Hypothermia should be rewarmed once the Soldier is under shelter and able to stay warm. Do not rub the extremity. Do not rewarm the extremity in NFCI unless frostbite is also present. During the exam, it is important to look for other injuries, especially in the setting of trauma.',
                                specLim: ['limit exposure to cold environments']
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Unable to perform duties", noteTag: { target: 'hpi', label: 'unable to perform duties' } },
                    { text: "Symptom > 1 week", noteTag: { target: 'hpi', label: 'symptoms lasting longer than 1 week' } },
                    { text: "Pain not controlled", noteTag: { target: 'hpi', label: 'pain not controlled' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Symptoms lasting longer than one week will need a more in-depth evaluation. If the Soldier is unable to perform duties, a profile for one week may initially be required.'
                            }
                        ],
                        disposition: [Disposition[1]],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['immersion foot'],
                                text: 'rewarm the extremity gradually with bed rest, elevation of the extremity, and air drying at room temperature. Rapid warming can increase pain, swelling, and risk of further injury in the extremity. Limit activities with affected extremity and keep elevated for three days. Soldier may have a “slapping, flat footed” gait upon starting to walk that should improve within a week. Rehydrate with warm IV fluids and provide tetanus prophylaxis if required (discuss with AEM prior to giving). Ibuprofen, amitriptyline (requires a privileged provider prescription) as needed for pain. A fan to cool the affected extremity can also help with the pain. Refer to AEM if pain is not controlled. Return to clinic if new symptoms develop, condition worsens, signs of infection.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Rest, elevate, and air dry affected extremity at room temperature. Limit activities for 3 days. Rehydrate with warm IVF, tetanus prophylaxis (AEM approval required). Ketorolac for moderate pain. Ibuprofen as needed for minor pain. Amitriptyline at night as needed for pain (provider prescription required). RTC if symptoms are worsening, signs of infection, new symptoms developing, or symptoms are not controlled with the MCP not improving after 1 week.',
                                    medFind: [medList[23], medList[24]],
                                    ancillaryFind: [
                                        { type: 'protocol', modifier: 'obtain IV access' },
                                        { type: 'protocol', modifier: 'tetanus prophylaxis' },
                                        { type: 'med', modifier: 'Amitriptyline' },
                                    ],
                                    specLim: ['limit activities for 3 days', 'elevate affected extremity x 3 days']
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "K-4",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Diffuse symptoms", noteTag: { target: 'hpi', label: 'diffuse symptoms' } },
                    { text: "Not exposed to dry wind", noteTag: { target: 'hpi', label: 'not exposed to dry wind' } },
                    { text: "Signs of infection", noteTag: { target: 'hpi', label: 'signs of infection' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['windburn', 'infection', 'cold weather injury'],
                                text: 'Since exposure to dry wind causes chapping, involvement of areas other than the hands and face or not being exposed to dry wind makes this diagnosis unlikely, and the Soldier should be referred for further evaluation. Presence of inflammation other than simple skin redness warms of the possibility of infection and requires evaluation for possible antibiotics. Numbness can be a sign of a cold injury.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['chapped skin'],
                                text: 'cover the exposed area so that it is no longer exposed to the drying wind. Apply moisturizing lotion (oil-based cream or ointment). Apply petroleum jelly or lip balm to the lips. Moisturizing cream can also protect from further wind effects',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Cover affected skin area. Apply moisturizing lotion to affected area. Apply petroleum jelly or lip balm to the lips, if needed. RTC if symptoms are worsening, signs of infection, or new symptoms develop.'
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "K-5",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "White or greyish-yellow color", noteTag: { target: 'hpi', label: 'white or grayish-yellow skin color' } },
                    { text: "Hard, or waxy to touch", noteTag: { target: 'hpi', label: 'skin hard or waxy to the touch' } },
                    { text: "Blisters, cyanosis after rewarming", noteTag: [{ target: 'pe', findingKey: 'appropriateColor', abnormalKey: 'cyanosisDerm' }, { target: 'hpi', label: 'blisters after rewarming' }] },
                    { text: "Hypothermia", noteTag: { target: 'hpi', label: 'hypothermia' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], modifier: 'pad or splint affected area. Move Soldier to a warm area. Remove wet clothing. Rewarm using body head and space/hypothermia blanket. Do not rub area, place area near fire/heating element, or rewarm area if chance of refreezing. Tetanus prophylaxis', planInstructions: ['affected area padded or splinted', 'moved to a warm area', 'wet clothing removed', 'rewarmed with body heat and a space or hypothermia blanket', 'area not rubbed, warmed near a heat source, or rewarmed where refreezing is possible', 'tetanus prophylaxis given'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['frostbite'],
                                text: 'Presentation includes complaints of a cold, numb, and clumsy affected area. Area may appear white or grayish-yellow and be hard or waxy to the touch. Blisters or cyanosis will be present after rewarming.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'pad or splint the affected area. Avoid walking/standing on frostbitten feet. If walking required for evacuation, do not rewarm prior to walking. Move Soldier to warm area. Remove wet clothing. Do not rewarm frostbitten area if there is a possibility of the area refreezing. Rewarm with placing area in warm water or body heat and space/hypothermia blanket. Do not place frostbitten area by heat source (risk of burns with sensory loss) or rub the frostbitten area.',
                                    ancillaryFind: [{ type: 'protocol', modifier: 'passive warming protocol' }]
                                }
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [
                            {
                                ...Disposition[2],
                                modifier: 'pad or splint affected area. Move Soldier to a warm area. Remove wet clothing. Rewarm using body head and space/hypothermia blanket. Do not rub area, place area near fire/heating element, or rewarm area if chance of refreezing. Tetanus prophylaxis',
                                planInstructions: ['affected area padded or splinted', 'moved to a warm area', 'wet clothing removed', 'rewarmed with body heat and a space or hypothermia blanket', 'area not rubbed, warmed near a heat source, or rewarmed where refreezing is possible', 'tetanus prophylaxis given'],
                                screenRefs: [{ id: 'K-3', label: 'Immersion Foot' }]
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['immersion foot'],
                                text: 'If not hypothermia or frostbite, screen for trench foot (protocol K-3).'
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "K-6",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Secondary infection", noteTag: { target: 'hpi', label: 'signs of secondary infection' } },
                    { text: "No nits or lice seen", noteTag: { target: 'hpi', label: 'no nits or lice seen on exam' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['secondary infection', 'contact dermatitis', 'scabies'],
                                text: 'Secondary infection is common due associated itching. If nits and lice are not seen, then further evaluation is needed for a different diagnosis (contact dermatitis or scabies).'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['pediculosis'],
                                text: 'wash clothes, sleeping linens, sleeping bag in hot water (above 149°F) or have them dry cleaned. If unable to wash or dry clean, place in a sealed bag for two weeks.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'launder clothes and bed linens in hot water.'
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['pediculosis (body)'],
                                text: 'lice live on the seams of the clothing. Permethrin 5% application can also be used in addition to laundering the clothes',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'apply permethrin 5% cream to body.',
                                    ancillaryFind: [{ type: 'med', modifier: 'permethrin 5% topical cream' }]
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['pediculosis (head)'],
                                text: 'wash the area without using conditioner and towel dry. Apply permethrin cream to saturate the affected area. Leave on for 10 minutes. Rinse with warm (not hot) water. Use a close toothed comb to remove nits (eggs from base of hair follicles). Repeat in one week if nits or lice are still present.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'wash hair without conditioner and towel dry. Apply permethrin 1% cream. leave on for 10 minutes. Rinse with warm waer. Remove nits and dead lice with thin toothed comb',
                                    medFind: [medList[33]]

                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['pediculosis (pubic)'],
                                text: 'screen for other STIs. Treat recent sexual contacts at the same time. Skin should be cool and dry. Apply permethrin cream to all affected areas (groin, buttock, thighs, trunk, and axillae) for 10 minutes and then rinse off in warm water. Remove nits with tweezers or thin toothed comb. Follow-up in 10 days. If unable to follow-up, retreat with permethrin cream in 10 days due to 40% of Soldiers not having cleared the infection with one treatment.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'screen for other STDs. Treat sexual partners at same time. Apply permethrin 1% cream to cool, dry areas (groin, buttock, upper thighs, trunk, axillae) for 10 minutes. Rinse with warm water. Follow-up in 10 days for repeat evaluation',
                                    medFind: [medList[33]],
                                    ancillaryFind: [
                                        { type: 'lab', modifier: 'RPR / syphilis screen' },
                                        { type: 'lab', modifier: 'HIV' },
                                        { type: 'lab', modifier: 'GC/CT NAAT' },
                                        { type: 'lab', modifier: 'Urinalysis' },
                                        { type: 'protocol', modifier: 'contact tracing' },

                                    ]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "K-7",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Swelling of Lips or Tongue", noteTag: { target: 'hpi', label: 'swelling of the lips or tongue' } },
                    { text: "Trouble Breathing", noteTag: { target: 'hpi', label: 'difficulty breathing' } },
                    { text: "Abnormal Vital Signs" }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Wheezing, SOB", noteTag: [{ target: 'pe', findingKey: 'noWheezes', abnormalKey: 'wheezing' }, { target: 'hpi', label: 'shortness of breath' }] },
                    { text: "Hives, H/O allergy", noteTag: { target: 'hpi', label: 'hives or history of allergy' } },
                    { text: "Poisonous insects", noteTag: { target: 'hpi', label: 'exposure to poisonous insects' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: 'Epi pen if indicated',
                                planInstructions: ['epinephrine auto-injector given if indicated']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Wheezing, shortness of breath: immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['anaphylaxis'],
                                text: 'Red flags, hives, or history of severe reaction from similar insect bite (bee sting allergy), have Soldier inject epinephrine pen if indicated (signs of respiratory or circulatory compromise) and refer to a privileged provider immediately. Reported poisonous insect bite (brown recluse, black widow, etc.) should also be immediately referred.',
                                medFind: [medList[17]]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "No signs of bite", noteTag: { target: 'hpi', label: 'no visible signs of a bite' } },
                    { text: "Blister, ulcer, pain", noteTag: { target: 'hpi', label: 'blister, ulcer, or pain at the site' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If no signs of an insect bite can be seen, a blister or ulcer is present, or there is moderate to severe pain, refer to the AEM for further evaluation because it may be something other than an insect bite.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['insect bite'],
                                text: 'remove any stinger, head of tick, or other biting apparatus left at the bite site. Clean with povidone-iodine (betadine) solution. Apply calamine lotion or hydrocortisone 1% cream four times per day as needed for itching. Apply cold compress or ice pack as needed for swelling. Return to clinic if symptoms worsen, new symptoms develop, or symptoms are not improving within 48 hours',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'remove any stinger, head of tick, or other biting apparatus. Clean site with povidone-iodine solution. Apply calamine lotion or hydrocortisone 1% cream every 6 hours as needed for itching. Apply an ice pack as needed for swelling. RTC if symptoms worsen, new symptoms develop, or symptoms are not improving within 48 hours',
                                    medFind: [medList[37], medList[12], medList[21]]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "L-1",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Known Infection", noteTag: { target: 'hpi', label: 'known infection in the source' } },
                    { text: "High Risk Contact", noteTag: { target: 'hpi', label: 'high-risk contact' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red Flags" },
                    { text: "High risk exposure", noteTag: { target: 'hpi', label: 'high-risk exposure' } },
                    { text: "Exposure with HIV", noteTag: { target: 'hpi', label: 'exposure involving HIV' } },
                    { text: "In a lab", noteTag: { target: 'hpi', label: 'exposure occurred in a laboratory' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: "wound care. Document exposure",
                                planInstructions: ['wound care provided', 'exposure documented']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['HIV exposure', 'hepatitis B exposure', 'hepatitis C exposure'],
                                text: 'Known or high risk contacts for HIV should be offered prophylaxis medications to decrease the risk of infection if they had non-intact skin, mucous membrane, blood, or at risk body fluid exposures. Prophylaxis medications should be started within two hours of initial exposure but no later than 72 hours. With hepatitis B, immunoglobulin should be provided within 24 hours of exposure but no later than one week. With hepatitis C, post exposure management is with early detection and treatment of an infection',
                                ancillaryFind: [
                                    { type: 'med', modifier: 'HIV post-exposure prophylaxis within 2-72 hours of exposure' },
                                    { type: 'lab', modifier: 'HIV' },
                                    { type: 'lab', modifier: 'HEP B panel' },
                                    { type: 'lab', modifier: 'HEP C panel' },
                                    { type: 'med', modifier: 'Hepatitis B immunoglobulin within 24 hours - 1 week of exposure' },
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: ">7 days from exposure", noteTag: { target: 'hpi', label: 'more than 7 days since exposure' } },
                    { text: "No risk exposure", noteTag: { target: 'hpi', label: 'no-risk exposure' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['HIV exposure', 'hepatitis B exposure', 'hepatitis C exposure'],
                                text: 'Feces, nasal secretions, saliva, gastric secretions, sputum, sweat, tears, and urine are not considered to be infectious without blood being present within them. Intact skin is a successful barrier to potentially infectious fluid. Note that cuts, abrasions, dermatitis are not considered intact skin. These exposures should be referred to the AEM for counseling and referral to a privileged provider if needed. Exposures that are over seven days old are no longer within the window for prophylaxis treatment. They should be referred to the AEM for counseling and required laboratory testing.',
                                ancillaryFind: [
                                    { type: 'lab', modifier: 'HIV' },
                                    { type: 'lab', modifier: 'HEP B panel' },
                                    { type: 'lab', modifier: 'HEP C panel' },
                                    { type: 'protocol', modifier: 'infectious disease counseling' },
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['HIV exposure', 'hepatitis B exposure', 'hepatitis C exposure'],
                                text: 'for Soldiers who are exposed to blood or body fluids through a wound or mucous membrane, wash the area with soap and water or flush the mucous membranes with saline or water. Clean any wounds with an alcohol-based hand hygiene agent. Alcohol helps kills the HIV virus. Document the exposure with: source person and Soldier risk factors, serologic tests (HIV, hepatitis B, hepatitis C), type of exposure to include instrument (hollow bore needle, scalpel if indicated), time of incident, body fluid involved, body location of exposure to include depth of wound, and contact time with contaminated fluid. If the source person is known to be infected, it is important to determine the person’s most recent viral load and previous treatment to include drug resistance.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Ensure the following information is documented in the healthcare record before the patient leaves: HCP - the following information should be obtained from the injured HCP and verified from their medical/occupational health record. Dates of HepB immunizations, post-immunization titer, if known, previous testing (if available) for HBV and HCV, Tetanus immunization status, current medications, current or underlying medical conditions that might influence use of/response to vaccination. EXPOSURE - the following information regardint the exposure should be obtained: the date and time of the exposure, nature of the exposure (i.e., non-intact skin, mucosal, percutaneous, human bite), type of fluid (i.e., blood, blood contaminated fluid, or other contaminated fluid), body location of the exposure and contact time with the contaminated fluid, for percutaneous injuries a description of the injury (e.g., depth of wound, solid versus hollow needle, sharp use in source patient) ',
                                    ancillaryFind: [
                                        { type: 'lab', modifier: 'HIV' },
                                        { type: 'lab', modifier: 'HEP B panel' },
                                        { type: 'lab', modifier: 'HEP C panel' },
                                        { type: 'protocol', modifier: 'infectious disease counseling' },
                                    ]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "L-2",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Exposed Pulp", noteTag: { target: 'hpi', label: 'exposed pulp' } },
                    { text: "Avulsed Tooth", noteTag: { target: 'hpi', label: 'avulsed tooth' } },
                    { text: "Severe Pain", noteTag: { target: 'hpi', label: 'severe pain' } },
                    { text: "Trauma", noteTag: { target: 'hpi', label: 'trauma' } },
                    { text: "Chest Pain, SOB", noteTag: { target: 'hpi', label: 'chest pain and shortness of breath' } }
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red Flags" },
                    { text: "Loose tooth", noteTag: { target: 'hpi', label: 'loose tooth' } },
                    { text: "Abscess/ infection", noteTag: { target: 'hpi', label: 'dental abscess or infection' } },
                    { text: "Gingivitis, periodontitis", noteTag: { target: 'hpi', label: 'gingivitis or periodontitis' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], text: 'Dentist or Provider Now' }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['exposed pulp', 'oral infection'],
                                text: 'Exposed pulp (feathery material in middle of tooth) knocked out tooth with tooth present, severe pain, signs of oral infection (redness, gum bleeding, and swelling) should be referred to the Dentist. Trauma with associated jaw pain, sinus problems with tooth pain, heart symptoms with jaw pain (SOB, sweating, lightheaded, chest pain/pressure), signs of face infection, or if the dentist is not available should be referred to the supervising privileged provider',
                                ancillaryFind: [{ type: 'refer', modifier: 'dental' }]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Broken tooth", noteTag: { target: 'hpi', label: 'broken tooth' } },
                    { text: "Issue not below" },
                    { text: "Jaw pain not from trauma", noteTag: { target: 'hpi', label: 'jaw pain not from trauma' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[1],
                                text: "Dentist or AEM Now"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['broken tooth without exposued pulp', 'TMJ dysfunction', 'infection'],
                                text: 'AEM can provide temporary pain medications and treatment for a broken tooth (pulp is not showing). Jaw pain not from trauma can be further evaluated by the AEM for temporomandibular joint dysfunction or infection.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['furry tongue', 'leukoplakia'],
                                text: 'benign condition often due to antibiotic use, tobacco use or poor oral hygiene. Treatment is to brush the area with toothpaste and a soft toothbrush three times per day. White patches on the oral mucosa (leukoplakia) is a benign condition often due to smokeless tobacco use or mechanical irritation (braces, chewing). Instruct on importance of surveillance during dental visits, because there is a risk that it could progress to cancer over the next 10 years. If an area is indurated, refer to a dentist now to be evaluated to determine if a biopsy is necessary.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'Furry tongue - brush the tongue with toothpaste and a soft toothbrush 3 times per day. White plaque (leukoplakia): counsel the Soldier on importance of surveillance during yearly dental exams. If an indurated area is present, Soldier should be referred to a dentist',
                                    ancillaryFind: [{ type: 'refer', modifier: 'dental if induration present' }]
                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['halitosis'],
                                text: 'mostly commonly from poor oral hygiene and caused by bacteria on material between the teeth and on the back third of the tongue. It can also be related to eating certain types of food/beverages, smoking, low saliva flow states (sleeping, dry mouth), or infection/inflammation (tonsils, sinuses, bronchitis). After obtaining a history, refer to provider or dentist if indicated. Otherwise, instruct on the likely cause and importance of proper oral hygiene with brushing three times per day and flossing daily. Return to clinic if symptoms are not improving within one week or additional symptoms develop.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'screen for causes of bad breath. Refer to provider or dentist if indicated. Otherwise, counsel on likely cause and importance of good oral hygiene. RTC if not improving within 1 week or new symptoms develop.'
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "L-3",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: "Diffuse", noteTag: { target: 'hpi', label: 'diffuse lesions' } },
                    { text: "Bloody Diarrhea", noteTag: { target: 'hpi', label: 'bloody diarrhea' } }
                ],
                answerOptions: []
            },
            {
                text: "Perform an oral Exam",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Red Flags" },
                    { text: "Painless", noteTag: { target: 'hpi', label: 'painless lesion' } },
                    { text: "Also located in groin", noteTag: { target: 'hpi', label: 'lesions also located in the groin' } },
                    { text: "H/O bloody diarrhea", noteTag: { target: 'hpi', label: 'history of bloody diarrhea' } },
                    { text: "Diffuse rash", noteTag: { target: 'hpi', label: 'diffuse rash' } },
                    { text: ">2 weeks", noteTag: { target: 'hpi', label: 'lesions present more than 2 weeks' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems.'
                            },
                            {
                                type: 'dmp',
                                ddx: ['stevens-Johnson syndrome', 'erythema multiforme', 'lupus', 'behcet\'s syndrome', 'crohn\'s disease'],
                                text: 'Diffuse lesions can be a sign of an inflammatory disorder (Stevens-Johnson syndrome, erythema multiforme). Painless lesion can be a sign of lupus. Lesions within the mouth and groin can represent Behcet’s syndrome. Mouth sores can be a sign of Crohn’s Disease requiring further evaluation by the supervising privileged provider. Lesions that have been present for over two weeks need further evaluation to rule out other causes.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Cluster of ulcers", noteTag: { target: 'pe', findingKey: 'noMassesOrLesions', abnormalKey: 'oralLesionUlcer' } },
                    { text: ">5mm ulcer", noteTag: { target: 'hpi', label: 'oral ulcer larger than 5 mm' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['HSV', 'HZV'],
                                text: 'Herpes simplex and herpes zoster can both presents as a cluster of ulcers. When it is within the mouth, refer the Soldier to the AEM for further evaluation. Large oral ulcers could be from other causes or require additional treatment.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['aphthous ulcer (canker sore)'],
                                text: 'most common oral ulcer. They present as small, painful, shallow, round, or oval oral ulcers with a grayish base. Apply ¼ inch of triamcinolone oral paste to the ulcer at bedtime. It should resolve 10-14 days. Refer to the supervising privileged provider if there is a history of severe stomach pain or bloody diarrhea. Instruct the Soldier to return to the clinic for further evaluation if new symptoms develop, symptoms worsen, or the symptoms are not controlled with the current regimen or resolved within two weeks.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'apply 1/4 inch of triamcinolone acetate oral paste to the ulcer at bedtime. It should resolve in 10-14 days. RTC if symptoms are worsening, new symptoms developing, or symptoms are not controlled with the MCP or resolved within 2 weeks.',
                                    ancillaryFind: [{ type: 'med', modifier: 'triamcinolone acetate oral paste' }]

                                }
                            },
                            {
                                type: 'dmp',
                                ddx: ['hand, foot, and mouth disease'],
                                text: 'common in children. It presents with oval pale papules with a red rim on the palms and soles of the feet with an aphthous ulcer. Elevated temperature, feeling tired, and a sore throat often start before the lesions appear. Treatment is supportive. Provide acetaminophen as needed for elevated temperature and ibuprofen as needed for malaise. Lozenges, salt water gargles (1/4 teaspoon of salt in 1 cup of warm water) and drinking warm fluids may also help with the sore throat. Instruct the Soldier to return to the clinic for further evaluation if new symptoms develop, symptoms worsen, or the symptoms are not controlled with the current regimen or resolved within two weeks.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'lesions on the palms and soles of the feet. provide ketorolac, acetaminophen every 6 hours as needed for fever, ibuprofen every 6 hours as needed for malaise, and lozenges or lidocaine gargle as needed for sore throat. RTC if symptoms are worsening, new symptoms developing, or symptoms are not controlled with the MCP or resolved within 2 weeks.',
                                    medFind: [medList[24], medList[0], medList[23], medList[8], medList[25]]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "L-4",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Narcotic, Psych med" },
                    { text: "Sleeping med" },
                    { text: "Birth control" },
                    { text: "Chronic medication" }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                type: "OTHER",
                                text: "Place secure message or T-Con for Provider"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['repeat prescription'],
                                text: 'Narcotics, psychiatric medications, sleeping medicines, birth control, and chronic medications should be referred to a privileged provider as a secure message or telephone consult. The privileged provider will need to determine if the underlying condition is still being adequately treated and when the next follow-up appointment is needed.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Acute condition that failed initial treatment", noteTag: { target: 'hpi', label: 'acute condition that failed initial treatment' } },
                    { text: "Prescription" }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[1], text: "Refer to AEM" }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['repeat prescription'],
                                text: 'Acute conditions that have failed initial treatment should be referred to the supervising privileged provider for further evaluation. Acute medication can be re-provided if the Soldier lost his or her medication. Prior to re-providing the medication, review the Soldier’s medical record to determine how much longer he or she is supposed to be on the medication.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [
                            {
                                type: "OTHER",
                                text: "Provide Acute OTC Medication"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['repeat prescription'],
                                text: 'Acute conditions that have failed initial treatment should be referred to the supervising privileged provider for further evaluation. Acute medication can be re-provided if the Soldier lost his or her medication. Prior to re-providing the medication, review the Soldier’s medical record to determine how much longer he or she is supposed to be on the medication.'
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "L-5",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Provide Counseling",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Not stable relationship" },
                    { text: "No children" },
                    { text: "Under 30 years old" },
                    { text: "PCM Performs" }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                type: "OTHER",
                                text: "Schedule appointment with PCM"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['requesting vasectomy'],
                                text: 'Vasectomy is for permanent birth control. If the Soldier is not in a stable relationship with acceptance of the other person, doesn’t already have kids, or is under 30 years old, then refer to the privileged provider for counseling prior to referring the Soldier for a vasectomy. If the privileged provider performs vasectomies, the privileged provider will need to counsel the Soldier before the procedure.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [
                            {
                                type: "OTHER",
                                text: "Message Provider or Local Policy"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['requesting vasectomy'],
                                text: 'Process to schedule a vasectomy varies by location. Message the privileged provider (Secure Messaging, T-con, etc.) to request a referral for the procedure or follow local process if different.'
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "L-6",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Provide Counseling",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Rabies" },
                    { text: "Not required" },
                    { text: "Requested early" },
                    { text: "Contraindication for immunization" },
                    { text: "Medic not trained" }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                type: "CAT I",
                                text: "Provider Now (Rabies) or AEM Now"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['requires rabies ppx', 'routine immunization'],
                                text: 'Rabies immunoglobulin needs to be referred to the supervising privileged provider. Routine immunizations are normally provided only at scheduled times. If the immunization is requested early, is not on the required immunization series, is contraindication, or you are not trained to provide, then refer the Soldier to the AEM. Contraindications include history of a severe reaction to a vaccine, eggs or egg protein, neomycin, or streptomycin. Being immunocompromised, around an immunocompromised person, or pregnant are contraindications that require further evaluation.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['routine immunization'],
                                text: 'If the clinic does not have the immunization requested, refer the Soldier to the appropriate location (readiness clinic, immunizations, etc.). If the clinic does have the immunization and you are trained to provide it, obtain approval from your AEM. After obtaining approval, counsel the Soldier on the immunization, confirm that there are no contraindications, and provide the vaccine according to the package insert. After providing the vaccine, document the vaccination information in the appropriate databases or follow the local policy to have the information documented. Observe Soldier for 15 minutes post-immunization prior to discharge. Have the Soldier return to clinic if symptoms develop after the vaccination to include a rash, local redness or infection, or fever.',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'If you don\'t have the immunization, refer to the appropriate location (readiness clinic, immunization, etc.). Obtain approval from the AEM. Counsel the patient on the vaccine. Confirm no contraindications. Provide the vaccine according to the packaged insert. Document the vaccination information in the required databases or follow local policy to have it documented. RTC if symptoms develop after the vaccine to include redness or infection at vaccine site, rash, anaphylaxis, seizure, or any other serious symptoms.',
                                    ancillaryFind: [{ type: 'protocol', modifier: 'give immunization' }]
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "L-7",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Lymph node exam",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Multiple body areas", noteTag: { target: 'pe', findingKey: 'noGeneralizedLad', abnormalKey: 'generalizedLad' } },
                    { text: "Unexplained weight loss", noteTag: { target: 'hpi', label: 'unexplained weight loss' } },
                    { text: "Supraclavicular", noteTag: { target: 'hpi', label: 'supraclavicular lymphadenopathy' } },
                    { text: "Posterior Cervical", noteTag: { target: 'pe', findingKey: 'noCervicalLad', abnormalKey: 'cervicalLadLymph' } },
                    { text: "Not mobile", noteTag: { target: 'hpi', label: 'non-mobile (fixed) lymph node' } },
                    { text: "Not soft", noteTag: { target: 'hpi', label: 'firm or rubbery lymph node' } },
                    { text: "No recent infection", noteTag: { target: 'hpi', label: 'no recent infection' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier presents with any of the red flags, immediately disposition the Soldier as “Provider Now.” These can be signs of significant underlying medical problems'
                            },
                            {
                                type: 'dmp',
                                ddx: ['systemic illness', 'fibrosis'],
                                text: 'Unexplained weight loss and enlarged nodes in multiple body areas may represent a systemic illness. Supraclavicular and posterior cervical may represent a more concerning illness. Non-mobile and hard or rubbery nodes may represent nodal fibrosis. Lack a recent infection (within two weeks) or inflammation in the area of the lymph node to cause the lymph node to enlarge requires further evaluation by the supervising privileged provider.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [
                            {
                                type: "OTHER",
                                text: "Screen for infection Sx"
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['infection'],
                                text: 'Lymph nodes that are associated with a localized infection or inflammation may be screened according to patient presentation of potential infectious exposure/history, chills, sweats, fatigue, and/or intermittent fever (although, persistent fevers and/or any associated abnormal vital signs will require evaluation by supervising privileged provider).'
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "L-8",
        options: [
            {
                text: "Check blood pressure",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Greater than 150/90", noteTag: { target: 'hpi', label: 'blood pressure greater than 150/90' } },
                    { text: "Lower than 90 systolic", noteTag: { target: 'hpi', label: 'systolic blood pressure below 90' } },
                    { text: "Difference > 15 mmHg between arms", noteTag: { target: 'hpi', label: 'blood pressure difference greater than 15 mmHg between arms' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[0],
                                modifier: 'lay in dark, quiet room if BP elevated',
                                planInstructions: ['rested in a dark, quiet room for elevated blood pressure']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['hypertension', 'hypertensive urgency', 'aortic aneurysm'],
                                text: 'If the blood pressure is greater than 150/90 (either one or both of the two numbers are elevated), recheck the blood pressure after five minutes. If it is still greater than 150/90 or the systolic blood pressure is lower than 90 refer the Soldier to a privileged provider for evaluation. Blood pressure over 180/120 is considered severe (hypertensive urgency) and requires prompt treatment. Severe hypertension can cause permanent end organ damage. Have the Soldier lay down in a dark, quiet room while waiting for transport or to be seen by the privileged provider. A difference of greater than 15mmHg between arms suggests an arterial issue.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Last day of 5 day blood pressure check" },
                    { text: "Orthostatic Hypotension", noteTag: { target: 'hpi', label: 'orthostatic hypotension' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [
                            {
                                ...Disposition[1],
                                modifier: 'start IVF if orthostatic',
                                planInstructions: ['IV fluids started if orthostatic']
                            }
                        ],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['orthostatic hypotension', 'last day of BP check'],
                                text: 'On the last day of the blood pressure check, refer the Soldier to the AEM to evaluate the recorded blood pressures. Orthostatic hypotension is usually associated with feeling lightheaded upon standing and systolic blood pressure drops by 20, diastolic blood pressure drops by 10, or heart rate increases by 20 with standing.',
                                ancillaryFind: [
                                    { type: 'protocol', modifier: 'tilts test' },
                                    { type: 'protocol', modifier: 'obtain IV access' },
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [Disposition[2]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['BP check'],
                                text: ' If it is not the last blood pressure check, remind the Soldier to return for his or her next check. '
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "L-9",
        options: [
            {
                text: "Record Review",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "MEDPROS RED?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[4], text: 'Schedule appointment or refer for service' }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If MEDPROS is identified as being red, instruct the Soldier on how to correct the medical readiness deficiencies, and schedule an appointment as needed.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "Non-deployable profile" },
                    { text: "Behavioral Health" },
                    { text: "Specialty Care" }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[4], text: 'Schedule appointment' }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'Identification of a non-deployable profile, behavioral health appointments, specialty care appointments, or a pregnant or postpartum Soldier requires a referral to the supervising privileged provider for further evaluation prior to having the form signed. '
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [{ ...Disposition[4], text: 'Fill out paper. Provider review and sign' }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If no deficiencies or issues are identified, fill out the form for the supervising privileged provider to review and sign. Instruct the Soldier to wait or return at a later specified time depending on supervising privileged provider availability and local policy.'
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "L-10",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Enrolled in ABCP", noteTag: { target: 'hpi', label: 'enrolled in the Army Body Composition Program' } },
                    { text: "BMI > 30 and not muscular build", noteTag: { target: 'hpi', label: 'BMI over 30 (non-muscular build)' } },
                    { text: "Struggling with weight for >6 months", noteTag: { target: 'hpi', label: 'struggling with weight for more than 6 months' } },
                    { text: "H/O failing Ht/Wt/Tape", noteTag: { target: 'hpi', label: 'history of failing height/weight/tape' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[4], text: 'Schedule Provider Appointment', modifier: 'Screening labs. BHC referral. Dietician referral', planOrders: { lab: ['screening labs'], referral: ['behavioral health', 'dietician'] } }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['obesity', 'thyroid disorder', 'diabetes'],
                                text: 'Soldiers who are enrolled in the Army Body Composition Program (AR 600-9) are required to meet with a dietician or privileged provider if a dietician is not available. The privileged provider should screen the Soldier for medical causes of his or her weight gain. Screening labs include TSH, lipids, fasting glucose, and liver function tests. Hypothyroidism can cause weight gain and should be screened for with a TSH. Obesity is associated with diabetes, high cholesterol, and inflammation of the liver. Cholesterol, fasting glucose, and liver function tests should be screened to look for associated medical problems. Evaluation should also include screening for sleep apnea, hypertension, polycystic ovary syndrome, osteoarthritis, heartburn, and depression by history and physical exam. Soldier should be referred to the dietician while the lab results and privileged provider appointment are pending. Behavioral health consult should be offered and information about other poster services (wellness centered) provided. Same screening should be performed for Soldiers who’s BMI is over 30, have been struggling to maintain their weight through multiple diets for over six months, or have a history of being placed on the Army Body Composition Program.',
                                ancillaryFind: [
                                    { type: 'lab', modifier: 'TSH' },
                                    { type: 'lab', modifier: 'lipid panel' },
                                    { type: 'lab', modifier: 'fasting glucose' },
                                    { type: 'lab', modifier: 'liver function test' },
                                    { type: 'refer', modifier: 'dietician' },
                                    { type: 'refer', modifier: 'behavioral health if indicated' },
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Do any of the following apply?",
                type: "choice",
                questionOptions: [
                    { text: "New Issue", noteTag: { target: 'hpi', label: 'new weight-control concern' } },
                    { text: "BMI > or equal to 25", noteTag: { target: 'hpi', label: 'BMI 25 or greater' } },
                    { text: "Recent profile", noteTag: { target: 'hpi', label: 'recent profile' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[4], text: 'Wellness center or dietician referral' }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['obesity', 'overweight'],
                                text: 'Soldiers who are requesting assistance with weight control that is a new issue should be provided information on community resources that are available which may include the Wellness Center, access to a dietician, an athletic trainer, or strength and conditioning coach and offered a referral to behavioral health consultant if available.',
                                ancillaryFind: [
                                    { type: 'refer', modifier: 'Armed Forces Wellness Center' },
                                    { type: 'refer', modifier: 'dietician' },
                                    { type: 'refer', modifier: 'H2F' },
                                    { type: 'refer', modifier: 'behavioral health if indicated' },
                                ]
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [{ ...Disposition[4], text: 'Wellness center or dietician referral' }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'provided information on community resources that are available which may include the Wellness Center, access to a dietician, an athletic trainer, or strength and conditioning coach and offered a referral to behavioral health consultant if available.',
                                ancillaryFind: [
                                    { type: 'refer', modifier: 'Armed Forces Wellness Center' },
                                    { type: 'refer', modifier: 'dietician' },
                                    { type: 'refer', modifier: 'H2F' },
                                    { type: 'refer', modifier: 'behavioral health if indicated' },
                                ]
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "L-11",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Appears sick, AMS, uncomfortable", noteTag: [{ target: 'pe', findingKey: 'aoX4', abnormalKey: 'confused' }, { target: 'pe', findingKey: 'noAcuteDistress', abnormalKey: 'acuteDistress' }] },
                    { text: "HR > 100, RR > 20", noteTag: [{ target: 'pe', findingKey: 'normalRate', abnormalKey: 'tachycardia' }, { target: 'pe', findingKey: 'nonLaboredRespirations', abnormalKey: 'tachypnea' }] },
                    { text: "BP > 150/90", noteTag: { target: 'hpi', label: 'blood pressure greater than 150/90' } },
                    { text: "Moderate - Severe pain", noteTag: { target: 'hpi', label: 'moderate to severe pain' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If Soldier appears sick or unstable (pale, sweaty, dazed look in eyes), confused or has an altered mental status, uncomfortable (can’t stop moving or refusing to move due to pain), has abnormal vital signs, or describes pain as five or higher, refer to the supervising privileged provider now for further evaluation and treatment. All of these scenarios may represent a more significant illness or injury.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Complaint does not apply to another algorithm on the list?",
                type: "choice",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the complaint is not on the list, does not fit under another protocol, and the Soldier appears stable with normal vital signs, refer to the AEM for further evaluation, treatment, and disposition. '
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [{ ...Disposition[4], text: "Screen Symptoms" }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the complaint is not on the list but you recognize it as being under a protocol on the list or another way of saying a complaint that is on the list, screen according to the protocol that the Soldier’s complaint refers to.'
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "L-12",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Current symptoms are present?",
                type: "initial",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If the Soldier has symptoms, screen the Soldier according to the protocol that represents his or her symptoms. Since nonprescription medications can be dangerous if not used properly, the Soldier should be screened first to ensure that the medications requested are appropriate for his or her current symptoms.'
                            }
                        ],
                        disposition: [
                            { ...Disposition[4], text: 'Screen Symptoms', modifier: 'discuss with AEM' }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Soldier is traveling on Temporary Duty to a location without easy access to medical care?",
                type: "choice",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'If a Soldier is traveling on temporary duty (TDY) to a location where medical care is not easily accessible and local policy supports providing travel medications, he or she may request a travel pack of medications. Evaluate for the risk of malaria and other diseases. Discuss the request with the supervising privileged provider. Provide travel medications as authorized by your supervising privileged provider and local policy. Example medications include ibuprofen (pain), diphenhydramine (allergies/ reaction), pseudoephedrine (congestion), loperamide and ciprofloxacin (diarrhea), doxycycline (malaria prophylaxis). Supervising privileged provider must approve all travel medications.'
                            }
                        ],
                        disposition: [{ ...Disposition[4], text: 'provide travel pack medications', modifier: 'local SOP or discuss with provider' }],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [
                            { ...Disposition[4], text: 'Discuss with AEM' }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "L-13",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [
                    { text: 'Abnormal Vital Signs/Fever > 101°F', noteTag: { target: 'hpi', label: 'abnormal vital signs or fever > 101°F' } },
                    { text: 'Shortness of Breath', noteTag: { target: 'hpi', label: 'shortness of breath' } },
                    { text: 'Cough with or without blood clots or frank blood', noteTag: { target: 'hpi', label: 'cough with or without hemoptysis' } },
                    { text: 'Stiff neck', noteTag: { target: 'hpi', label: 'stiff neck' } },
                    { text: 'Altered mental status', noteTag: { target: 'pe', findingKey: 'aoX4', abnormalKey: 'confused' } },
                    { text: 'Cyanosis', noteTag: { target: 'pe', findingKey: 'appropriateColor', abnormalKey: 'cyanosisDerm' } },
                    { text: 'Ancillary muscle use', noteTag: { target: 'pe', findingKey: 'noAccessoryMuscleUse', abnormalKey: 'accessoryMuscleUse' } },
                    { text: 'SIRS criteria', noteTag: { target: 'hpi', label: 'meets SIRS criteria' } },
                    { text: 'Airway Swelling', noteTag: { target: 'hpi', label: 'airway swelling' } },
                    { text: 'Hives', noteTag: { target: 'hpi', label: 'hives' } },
                    { text: 'heat injury', noteTag: { target: 'hpi', label: 'heat injury' } },
                    { text: 'light sensitivity', noteTag: { target: 'hpi', label: 'light sensitivity (photophobia)' } },
                    { text: 'pregnant', noteTag: { target: 'hpi', label: 'pregnant' } },
                    { text: 'Seizure', noteTag: { target: 'hpi', label: 'seizure' } },
                    { text: 'Lightheaded', noteTag: { target: 'hpi', label: 'lightheadedness' } },
                ],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Fever > 101°F ", noteTag: { target: 'pe', findingKey: 'genAfebrile', abnormalKey: 'genFebrile' } },
                    { text: "Cough", noteTag: { target: 'hpi', label: 'cough' } },
                    { text: "shortness of breath", noteTag: { target: 'hpi', label: 'shortness of breath' } },
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[0], modifier: 'mask patient', planInstructions: ['patient masked'] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: ['COVID-19'],
                                text: 'If the Soldier presents with red flags (shortness of breath, fever >101°F, and cough) immediately mask patient and disposition the Soldier as “Provider Now.”'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 2,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Has patient had contact with a COVID positive person?",
                type: "choice",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[1], modifier: 'mask patient', planInstructions: ['patient masked'] }],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [{ ...Disposition[2], screenRefs: [{ id: 'A-3', label: 'Cold Symptoms' }, { id: 'D-1', label: 'Shortness of Breath' }, { id: 'G-2', label: 'Fever/Chills' }] }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'MCP for COVID-19: see A3 cold symptoms/allergies/cough. See D1 for shortness of breath. See G2 for fever/chills',
                                assocMcp: {
                                    type: 'mcp',
                                    text: 'home, no care/testing required. If symptoms develop contact command',
                                    specLim: ['quarters/quarantine x 14 days', 'follow local policy']
                                }
                            }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "M-1",
        options: [
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Rescreen Algorithm",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Worsening on treatment", noteTag: { target: 'hpi', label: 'worsening on treatment' } },
                    { text: "Previously saw provider or AEM", noteTag: { target: 'hpi', label: 'previously seen by provider or AEM' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[0]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'If the Soldier is worsening on treatment or failed the previous treatment regimen, he or she should be referred to the supervising privileged provider.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Screened a Self Care or AEM?",
                type: "choice",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [Disposition[1]],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'Soldier should not be screened to below the AEM level when he or she returns to the clinic for the same issue that was previously treated with minor-care. Soldier has the option to elevate his or her disposition to the next higher level (Provider Now) if he or she feels uncomfortable with seeing an AEM.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [{ ...Disposition[4], text: 'screen soldier' }],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    },
    {
        id: "M-2",
        options: [
            {
                text: "Rescreen if acutely ill",
                type: "action",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Red Flags",
                type: "rf",
                questionOptions: [],
                answerOptions: []
            },
            {
                text: "Do any of the following apply?",
                type: "initial",
                questionOptions: [
                    { text: "Screening dispositioned as provider now" },
                    { text: "Condition worsening", noteTag: { target: 'hpi', label: 'condition worsening' } },
                    { text: "Not improving", noteTag: { target: 'hpi', label: 'not improving' } }
                ],
                answerOptions: [
                    {
                        text: "Yes",
                        decisionMaking: [
                            {
                                type: 'dmp',
                                ddx: [],
                                text: 'Rescreen the Soldier if he or she appears acutely ill. Refer to the supervising privileged provider if he or she is worsening, not improving, or screen as “Provider Now” in the protocol.'
                            }
                        ],
                        disposition: [{ ...Disposition[0], modifier: 'rescreen if acutely ill' }],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [],
                        next: 3,
                        selectAll: false
                    }
                ]
            },
            {
                text: "Previously seen by provider or specialty clinic requesting Soldier to follow-up?",
                type: "choice",
                questionOptions: [],
                answerOptions: [
                    {
                        text: "Yes",
                        disposition: [{ ...Disposition[4], text: 'schedule appointment', modifier: 'discuss with AEM' }],
                        decisionMaking: [
                            {
                                type: 'dmp',
                                text: 'If possible, refer the Soldier to the original privileged provider. If the original privileged provider is not available, discuss the situation with the AEM. Based on local policy and original privileged provider availability, the Soldier may be scheduled with a different privileged provider that is covering for the original privileged provider or scheduled with the original privileged provider when he or she is next available. Explain to the Soldier when his or her follow-up will be.'
                            }
                        ],
                        next: null,
                        selectAll: true
                    },
                    {
                        text: "No",
                        disposition: [
                            { ...Disposition[4], text: 'schedule appointment' }
                        ],
                        next: null,
                        selectAll: false
                    }
                ]
            }
        ]
    }
]

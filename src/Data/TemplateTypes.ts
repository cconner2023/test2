export interface TextNode {
    type: 'text';
    content: string;
}

export interface StepNode {
    type: 'step';
    label: string;
}

export interface ChoiceNode {
    type: 'choice';
    label: string;
    options: string[];
    defaultValue?: string;
    noInsert?: boolean;
}

export interface BranchNode {
    type: 'branch';
    triggerField: string;
    branches: Record<string, TemplateNode[]>;
    label?: string;
    options?: string[];
}

export type TemplateNode = TextNode | StepNode | ChoiceNode | BranchNode;

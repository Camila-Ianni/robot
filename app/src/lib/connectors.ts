import type {
  AgentIntent,
  AgentIntentName,
  ConnectorHealthSnapshot,
  ConnectorPermission,
  ConnectorToolDefinition,
  UserData,
} from '@/types/todo';

export interface ToolExecutionResult {
  success: boolean;
  message: string;
  result?: Record<string, unknown>;
}

export interface ToolExecutionContext {
  intent: AgentIntent;
  transcript: string;
  sessionId: string;
  traceId: string;
  userData: UserData;
  selectedCategoryId: string | null;
}

export interface ConnectorTool extends ConnectorToolDefinition {
  execute: (args: Record<string, unknown>, context: ToolExecutionContext) => Promise<ToolExecutionResult> | ToolExecutionResult;
}

export interface ConnectorDefinition {
  id: string;
  displayName: string;
  description: string;
  intents: AgentIntentName[];
  tools: ConnectorTool[];
  healthCheck: (userData: UserData) => ConnectorHealthSnapshot;
}

export interface ToolAccessPolicy {
  allowed: boolean;
  message?: string;
}

export const registerConnectorMap = (connectors: ConnectorDefinition[]) => {
  return new Map(connectors.map(connector => [connector.id, connector]));
};

export const findConnectorForIntent = (
  connectors: Map<string, ConnectorDefinition>,
  intentName: AgentIntentName
) => {
  for (const connector of connectors.values()) {
    if (connector.intents.includes(intentName)) {
      return connector;
    }
  }

  return null;
};

export const findToolByIntent = (
  connector: ConnectorDefinition,
  intentName: AgentIntentName
) => {
  return connector.tools.find(tool => tool.name === intentName) || null;
};

export const collectConnectorHealth = (
  connectors: Map<string, ConnectorDefinition>,
  userData: UserData
) => {
  return Array.from(connectors.values()).map(connector => connector.healthCheck(userData));
};

export const mergePermissions = (tools: ConnectorTool[]): ConnectorPermission[] => {
  return [...new Set(tools.flatMap(tool => tool.permissions))];
};

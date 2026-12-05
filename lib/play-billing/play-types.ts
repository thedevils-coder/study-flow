export type PlayLineItem = {
  productId?: string;
  expiryTime?: string;
  autoRenewingPlan?: {
    autoRenewEnabled?: boolean;
  } | null;
  offerDetails?: {
    basePlanId?: string;
    offerId?: string;
  } | null;
};

export type PlaySubscriptionPurchaseV2 = {
  kind?: string;
  startTime?: string;
  subscriptionState?: string;
  latestOrderId?: string;
  acknowledgementState?: string | number;
  linkedPurchaseToken?: string;
  regionCode?: string;
  externalAccountIdentifiers?: {
    obfuscatedExternalAccountId?: string;
    obfuscatedExternalProfileId?: string;
  };
  lineItems?: PlayLineItem[];
};

export type PlaySubscriptionRow = {
  user_id: string;
  provider: string;
  entitlement_id: string;
  entitlement_ids: string[];
  product_id: string;
  state: string;
  expires_at: string | null;
  will_renew: boolean;
  purchase_token: string;
  order_id: string | null;
  linked_purchase_token: string | null;
  play_state: string | null;
  updated_at: string;
};

export const RTDN_SUBSCRIPTION_REVOKED = 12;

export type DeveloperNotification = {
  version?: string;
  packageName?: string;
  eventTimeMillis?: string;
  testNotification?: unknown;
  subscriptionNotification?: {
    version?: string;
    notificationType?: number;
    purchaseToken?: string;
    subscriptionId?: string;
  };
  voidedPurchaseNotification?: {
    purchaseToken?: string;
    orderId?: string;
    productType?: string | number;
    refundType?: string | number;
  };
};

export type PubSubPush = {
  message?: {
    data?: string;
    attributes?: Record<string, string>;
    messageId?: string;
  };
  subscription?: string;
};

import { getAccessToken } from "./auth.js";

const LINEAR_API = "https://api.linear.app/graphql";

interface GraphQLResponse<T = any> {
  data?: T;
  errors?: Array<{ message: string; path?: string[] }>;
}

export async function linearQuery<T = any>(
  query: string,
  variables?: Record<string, any>
): Promise<T> {
  const token = await getAccessToken();

  const response = await fetch(LINEAR_API, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Linear API error (${response.status}): ${text}`);
  }

  const result: GraphQLResponse<T> = await response.json();

  if (result.errors?.length) {
    const messages = result.errors.map((e) => e.message).join("; ");
    throw new Error(`GraphQL error: ${messages}`);
  }

  if (!result.data) {
    throw new Error("No data returned from Linear API");
  }

  return result.data;
}

// ─── Customer Queries ───────────────────────────────────────────────

export async function listCustomers(params: {
  first?: number;
  after?: string;
  filter?: Record<string, any>;
}) {
  const query = `
    query ListCustomers($first: Int, $after: String, $filter: CustomerFilter) {
      customers(first: $first, after: $after, filter: $filter) {
        nodes {
          id
          name
          domains
          externalIds
          logoUrl
          revenue
          size
          createdAt
          updatedAt
          owner { id name }
          status { id name color }
          tier { id name }
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }
  `;
  return linearQuery(query, {
    first: params.first || 50,
    after: params.after || undefined,
    filter: params.filter || undefined,
  });
}

export async function getCustomer(id: string) {
  const query = `
    query GetCustomer($id: String!) {
      customer(id: $id) {
        id
        name
        domains
        externalIds
        logoUrl
        revenue
        size
        createdAt
        updatedAt
        owner { id name }
        status { id name color }
        tier { id name }
        needs(first: 100) {
          nodes {
            id
            body
            priority
            createdAt
            updatedAt
            issue { id title identifier url }
            creator { id name }
          }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  `;
  return linearQuery(query, { id });
}

export async function createCustomer(input: {
  name: string;
  domains?: string[];
  externalIds?: string[];
  tierId?: string;
  revenue?: number;
  size?: number;
}) {
  const mutation = `
    mutation CustomerCreate($input: CustomerCreateInput!) {
      customerCreate(input: $input) {
        success
        customer {
          id
          name
          domains
          externalIds
          createdAt
        }
      }
    }
  `;
  return linearQuery(mutation, { input });
}

export async function updateCustomer(
  id: string,
  input: {
    name?: string;
    domains?: string[];
    ownerId?: string;
    statusId?: string;
    tierId?: string;
    logoUrl?: string;
    revenue?: number;
    size?: number;
  }
) {
  const mutation = `
    mutation CustomerUpdate($id: String!, $input: CustomerUpdateInput!) {
      customerUpdate(id: $id, input: $input) {
        success
        customer {
          id
          name
          domains
          updatedAt
        }
      }
    }
  `;
  return linearQuery(mutation, { id, input });
}

export async function deleteCustomer(id: string) {
  const mutation = `
    mutation CustomerDelete($id: String!) {
      customerDelete(id: $id) {
        success
      }
    }
  `;
  return linearQuery(mutation, { id });
}

// ─── Customer Need Queries ──────────────────────────────────────────

export async function listCustomerNeeds(params: {
  customerId?: string;
  first?: number;
  after?: string;
}) {
  if (params.customerId) {
    // Get needs through the customer object
    const query = `
      query CustomerNeeds($id: String!, $first: Int, $after: String) {
        customer(id: $id) {
          id
          name
          needs(first: $first, after: $after) {
            nodes {
              id
              body
              priority
              createdAt
              updatedAt
              issue { id title identifier url }
              creator { id name }
            }
            pageInfo { hasNextPage endCursor }
          }
        }
      }
    `;
    return linearQuery(query, {
      id: params.customerId,
      first: params.first || 50,
      after: params.after || undefined,
    });
  }

  // List all customer needs
  const query = `
    query AllCustomerNeeds($first: Int, $after: String) {
      customerNeeds(first: $first, after: $after) {
        nodes {
          id
          body
          priority
          createdAt
          updatedAt
          customer { id name }
          issue { id title identifier url }
          creator { id name }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  `;
  return linearQuery(query, {
    first: params.first || 50,
    after: params.after || undefined,
  });
}

export async function getCustomerNeed(id: string) {
  const query = `
    query GetCustomerNeed($id: String!) {
      customerNeed(id: $id) {
        id
        body
        priority
        createdAt
        updatedAt
        customer { id name }
        issue { id title identifier url }
        creator { id name }
      }
    }
  `;
  return linearQuery(query, { id });
}

export async function createCustomerNeed(input: {
  issueId: string;
  customerId?: string;
  customerExternalId?: string;
  body?: string;
  priority?: number;
  attachmentUrl?: string;
}) {
  const mutation = `
    mutation CustomerNeedCreate($input: CustomerNeedCreateInput!) {
      customerNeedCreate(input: $input) {
        success
        customerNeed {
          id
          body
          priority
          createdAt
          customer { id name }
          issue { id title identifier url }
        }
      }
    }
  `;
  return linearQuery(mutation, { input });
}

export async function updateCustomerNeed(
  id: string,
  input: {
    body?: string;
    priority?: number;
  }
) {
  const mutation = `
    mutation CustomerNeedUpdate($id: String!, $input: CustomerNeedUpdateInput!) {
      customerNeedUpdate(id: $id, input: $input) {
        success
        customerNeed {
          id
          body
          priority
          updatedAt
        }
      }
    }
  `;
  return linearQuery(mutation, { id, input });
}

export async function deleteCustomerNeed(id: string) {
  const mutation = `
    mutation CustomerNeedDelete($id: String!) {
      customerNeedDelete(id: $id) {
        success
      }
    }
  `;
  return linearQuery(mutation, { id });
}

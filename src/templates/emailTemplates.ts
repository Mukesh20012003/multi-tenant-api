

interface EmailTemplate {
  subject: string;
  body: (vars: Record<string, string>) => string;
}

export const emailTemplates: Record<string, EmailTemplate> = {
  USER_INVITED: {
    subject: 'You have been invited to {{tenantName}}',
    body: (vars) => `
Hello ${vars.userName},

You have been invited to join ${vars.tenantName} as a ${vars.role}.

Your account has been created with the email: ${vars.email}

Please contact your organisation administrator for login details.

Best regards,
${vars.tenantName} Team
    `.trim(),
  },

  API_KEY_ROTATED: {
    subject: 'API Key Rotated - {{tenantName}}',
    body: (vars) => `
Hello ${vars.ownerName},

An API key has been rotated for your organisation ${vars.tenantName}.

Details:
- Old key prefix: ${vars.oldKeyPrefix}
- New key prefix: ${vars.newKeyPrefix}
- Old key expires at: ${vars.expiresAt}
- Rotated by: ${vars.rotatedBy}
- IP Address: ${vars.ipAddress}

If you did not initiate this action, please contact support immediately.

Best regards,
${vars.tenantName} Security Team
    `.trim(),
  },

  RATE_LIMIT_WARNING: {
    subject: 'Rate Limit Warning - {{tenantName}}',
    body: (vars) => `
Hello ${vars.ownerName},

Your organisation ${vars.tenantName} has reached ${vars.percentage}% of the global rate limit.

Current usage: ${vars.currentCount} / ${vars.limit} requests per minute.

If this is unexpected, please review your API usage to avoid service disruption.

Best regards,
${vars.tenantName} Platform Team
    `.trim(),
  },
};


export function renderTemplate(
  templateName: string,
  variables: Record<string, string>
): { subject: string; body: string } | null {
  const template = emailTemplates[templateName];
  if (!template) return null;

  let subject = template.subject;
  for (const [key, value] of Object.entries(variables)) {
    subject = subject.replace(new RegExp(`{{${key}}}`, 'g'), value);
  }

  const body = template.body(variables);

  return { subject, body };
}
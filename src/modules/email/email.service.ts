import { prisma } from '../../config/database';
import { addEmailJob, EmailJobData } from '../../queues/emailQueue';
import { renderTemplate } from '../../templates/emailTemplates';
import { redis, isRedisConnected } from '../../config/redis';


export async function queueEmail(params: {
  tenantId: string;
  recipient: string;
  templateName: string;
  variables: Record<string, string>;
}): Promise<void> {
  const { tenantId, recipient, templateName, variables } = params;

  const rendered = renderTemplate(templateName, variables);
  if (!rendered) {
    console.error(`[EMAIL] Unknown template: ${templateName}`);
    return;
  }

  try {
    
    const emailLog = await prisma.emailLog.create({
      data: {
        tenantId,
        recipient,
        template: templateName,
        subject: rendered.subject,
        status: 'QUEUED',
      },
    });

    
    const jobData: EmailJobData = {
      tenantId,
      recipient,
      templateName,
      variables,
      emailLogId: emailLog.id,
    };

    await addEmailJob(templateName, jobData);
    console.log(`[EMAIL] Queued: ${templateName} to ${recipient}`);
  } catch (error) {
    console.error('[EMAIL] Failed to queue email:', error);
  }
}


export async function sendRateLimitWarning(
  tenantId: string,
  ownerEmail: string,
  ownerName: string,
  tenantName: string,
  currentCount: number
): Promise<void> {
  if (!isRedisConnected()) return;

  const warningKey = `email:ratelimit_warning:${tenantId}`;
  const alreadySent = await redis.get(warningKey);

  if (alreadySent) {
    console.log('[EMAIL] Rate limit warning already sent this hour, skipping');
    return;
  }

  await redis.set(warningKey, '1', 'EX', 3600);

  await queueEmail({
    tenantId,
    recipient: ownerEmail,
    templateName: 'RATE_LIMIT_WARNING',
    variables: {
      ownerName,
      tenantName,
      percentage: '80',
      currentCount: String(currentCount),
      limit: '1000',
    },
  });
}
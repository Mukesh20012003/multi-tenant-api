import { Queue, Worker, Job } from 'bullmq';
import nodemailer from 'nodemailer';
import { getEmailTransporter } from '../config/emailTransporter';
import { renderTemplate } from '../templates/emailTemplates';
import { prisma } from '../config/database';


const connection = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
  maxRetriesPerRequest: null,
  retryStrategy(times: number) {
    if (times > 10) return null;
    return Math.min(times * 500, 5000);
  },
  enableReadyCheck: false,
  reconnectOnError() {
    return true;
  },
};


export interface EmailJobData {
  tenantId: string;
  recipient: string;
  templateName: string;
  variables: Record<string, string>;
  emailLogId: string;
}


let emailQueue: Queue<EmailJobData> | null = null;
let emailWorker: Worker<EmailJobData> | null = null;
let queueReady = false;

function initializeQueue(): void {
  try {
    emailQueue = new Queue<EmailJobData>('email-queue', {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
        removeOnComplete: 100,
        removeOnFail: false,
      },
    });

    emailQueue.on('error', () => {
      
    });

    queueReady = true;
    console.log(' Email queue initialized');
  } catch (error) {
    console.error(' Email queue initialization failed:', error);
    queueReady = false;
  }
}

function initializeWorker(): void {
  try {
    emailWorker = new Worker<EmailJobData>(
      'email-queue',
      async (job: Job<EmailJobData>) => {
        const { tenantId, recipient, templateName, variables, emailLogId } = job.data;

        console.log(`[EMAIL] Processing: ${templateName} to ${recipient} (attempt ${job.attemptsMade + 1})`);

        
        const rendered = renderTemplate(templateName, variables);
        if (!rendered) {
          throw new Error(`Unknown email template: ${templateName}`);
        }

        
        const transporter = await getEmailTransporter();

        
        const info = await transporter.sendMail({
          from: '"Multi-Tenant API" <noreply@multitenant.api>',
          to: recipient,
          subject: rendered.subject,
          text: rendered.body,
        });

        
        const previewUrl = nodemailer.getTestMessageUrl(info) || null;
        if (previewUrl) {
          console.log(`[EMAIL] Preview URL: ${previewUrl}`);
        }

        
        try {
          await prisma.emailLog.updateMany({
            where: { id: emailLogId, tenantId },
            data: {
              status: 'SENT',
              attemptCount: job.attemptsMade + 1,
              previewUrl: previewUrl ? String(previewUrl) : null,
            },
          });
        } catch (dbError) {
          console.error('[EMAIL] Failed to update log:', dbError);
        }

        return { messageId: info.messageId, previewUrl };
      },
      {
        connection,
        concurrency: 5,
      }
    );

    emailWorker.on('completed', (job) => {
      console.log(`[EMAIL] Completed: ${job.data.templateName} to ${job.data.recipient}`);
    });

    emailWorker.on('failed', async (job, err) => {
      if (!job) return;

      console.error(`[EMAIL] Failed (attempt ${job.attemptsMade}): ${err.message}`);

      const isLastAttempt = job.attemptsMade >= (job.opts.attempts || 3);

      try {
        await prisma.emailLog.updateMany({
          where: { id: job.data.emailLogId, tenantId: job.data.tenantId },
          data: {
            status: isLastAttempt ? 'DEAD' : 'FAILED',
            attemptCount: job.attemptsMade,
            errorMessage: err.message,
          },
        });

        if (isLastAttempt) {
          console.error(`[EMAIL] Moved to dead letter: ${job.data.templateName}`);
        }
      } catch (dbError) {
        console.error('[EMAIL] Failed to update log on failure');
      }
    });

    
    emailWorker.on('error', () => {
      
    });

    console.log(' Email worker initialized');
  } catch (error) {
    console.error(' Email worker initialization failed:', error);
  }
}


initializeQueue();
initializeWorker();


export async function addEmailJob(
  templateName: string,
  data: EmailJobData
): Promise<void> {
  if (!emailQueue || !queueReady) {
    console.error('[EMAIL] Queue not ready, skipping email');
    return;
  }

  try {
    await emailQueue.add(templateName, data, {
      jobId: data.emailLogId,
    });
  } catch (error) {
    console.error('[EMAIL] Failed to add job to queue:', error);
  }
}


export async function getQueueStats(): Promise<{
  pending: number;
  failed: number;
  completed: number;
}> {
  if (!emailQueue || !queueReady) {
    return { pending: 0, failed: 0, completed: 0 };
  }

  try {
    const [pending, failed, completed] = await Promise.all([
      emailQueue.getWaitingCount(),
      emailQueue.getFailedCount(),
      emailQueue.getCompletedCount(),
    ]);
    return { pending, failed, completed };
  } catch {
    return { pending: 0, failed: 0, completed: 0 };
  }
}
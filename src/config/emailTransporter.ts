import nodemailer from 'nodemailer';
import { env } from './environment';

let transporter: nodemailer.Transporter | null = null;


export async function getEmailTransporter(): Promise<nodemailer.Transporter> {
  if (transporter) return transporter;

  
  if (env.SMTP_USER && env.SMTP_USER !== 'placeholder') {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: false,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
    console.log(' Email transporter created with configured SMTP');
    return transporter;
  }

  
  try {
    const testAccount = await nodemailer.createTestAccount();
    transporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
    console.log(' Email transporter created with Ethereal test account');
    console.log(` Ethereal user: ${testAccount.user}`);
    return transporter;
  } catch (error) {
    console.error(' Could not create email transporter:', error);
    
    transporter = nodemailer.createTransport({
      jsonTransport: true,
    });
    console.log(' Email transporter created in JSON/log mode (fallback)');
    return transporter;
  }
}
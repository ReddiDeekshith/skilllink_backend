const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST || 'smtp.gmail.com',
  port: parseInt(process.env.EMAIL_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

async function sendWorkerApprovalEmail(userEmail, userName, approvalLink) {
  const mailOptions = {
    from: process.env.EMAIL_FROM || 'SkillLink <noreply@skilllink.com>',
    to: userEmail,
    subject: '🎉 SkillLink - Confirm Your Worker Registration',
    html: `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: 'Segoe UI', Arial, sans-serif; background: #f4f6f9; margin: 0; padding: 0; }
          .container { max-width: 600px; margin: 40px auto; background: #fff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.1); }
          .header { background: linear-gradient(135deg, #2563EB, #7C3AED); padding: 40px 32px; text-align: center; }
          .header h1 { color: #fff; margin: 0; font-size: 28px; font-weight: 800; letter-spacing: -0.5px; }
          .header p { color: rgba(255,255,255,0.85); margin: 8px 0 0; font-size: 14px; }
          .body { padding: 40px 32px; }
          .body h2 { color: #1e293b; font-size: 22px; margin: 0 0 16px; }
          .body p { color: #475569; line-height: 1.7; font-size: 15px; margin: 0 0 20px; }
          .btn { display: inline-block; background: linear-gradient(135deg, #2563EB, #7C3AED); color: #fff !important; padding: 16px 36px; border-radius: 12px; text-decoration: none; font-weight: 700; font-size: 16px; letter-spacing: 0.3px; margin: 8px 0 24px; }
          .warning { background: #fef9c3; border: 1px solid #fde68a; border-radius: 10px; padding: 14px 18px; color: #92400e; font-size: 13px; margin: 0 0 20px; }
          .footer { background: #f8fafc; padding: 24px 32px; text-align: center; color: #94a3b8; font-size: 13px; border-top: 1px solid #e2e8f0; }
          .logo-icon { font-size: 40px; margin-bottom: 12px; display: block; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <span class="logo-icon">⚡</span>
            <h1>SkillLink</h1>
            <p>Worker Registration Confirmation</p>
          </div>
          <div class="body">
            <h2>Hello, ${userName}! 👋</h2>
            <p>Congratulations! You've applied to become a <strong>SkillLink Worker</strong>. You're just one step away from starting to earn on our platform.</p>
            <p>Click the button below to <strong>confirm your worker registration</strong> and activate your worker account:</p>
            <div style="text-align: center; margin: 32px 0;">
              <a href="${approvalLink}" class="btn">✅ Confirm & Become a Worker</a>
            </div>
            <div class="warning">
              ⏰ <strong>This link expires in 24 hours.</strong> If you did not request to become a worker, you can safely ignore this email.
            </div>
            <p>Once confirmed, you'll have access to your Worker Dashboard where you can manage bookings, set your availability, and start earning!</p>
          </div>
          <div class="footer">
            <p>© 2024 SkillLink. All rights reserved.</p>
            <p>If the button doesn't work, copy and paste this link: <br>${approvalLink}</p>
          </div>
        </div>
      </body>
      </html>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`Worker approval email sent to ${userEmail}`);
    return true;
  } catch (err) {
    console.error('Email send error:', err.message);
    return false;
  }
}

async function sendBookingNotificationEmail(toEmail, toName, subject, message) {
  const mailOptions = {
    from: process.env.EMAIL_FROM || 'SkillLink <noreply@skilllink.com>',
    to: toEmail,
    subject: `SkillLink - ${subject}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px;">
        <h2 style="color: #2563EB;">SkillLink Notification</h2>
        <p>Hi ${toName},</p>
        <p>${message}</p>
        <p style="color: #64748b; font-size: 13px; margin-top: 32px;">SkillLink Team</p>
      </div>
    `,
  };
  try {
    await transporter.sendMail(mailOptions);
  } catch (err) {
    console.error('Notification email error:', err.message);
  }
}

module.exports = { sendWorkerApprovalEmail, sendBookingNotificationEmail };

type PublicRequestType = "product_demo" | "implementation" | "school_registration";

type EmailRow = { label: string; value: unknown }[];

const requestLabels: Record<PublicRequestType, string> = {
  product_demo: "Product Demo Request",
  implementation: "Implementation Request",
  school_registration: "School Registration Request",
};

const requestSubjects: Record<PublicRequestType, string> = {
  product_demo: "New Product Demo Request | Academia HQ",
  implementation: "New Implementation Request | Academia HQ",
  school_registration: "New School Registration Request | Academia HQ",
};

export function escapeEmailHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function baseTemplate(content: string) {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;">
    <tr><td align="center">
      <table width="100%" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
        <tr><td style="background:linear-gradient(135deg,#7c3aed,#2563eb);padding:32px 40px;text-align:center;">
          <p style="margin:0;font-size:20px;font-weight:800;color:#ffffff;letter-spacing:-0.5px;">Academia HQ</p>
          <p style="margin:6px 0 0;font-size:12px;color:rgba(255,255,255,0.7);">Powered by Academia HQ</p>
        </td></tr>
        <tr><td style="padding:36px 40px;">${content}</td></tr>
        <tr><td style="padding:20px 40px;border-top:1px solid #f0f0f0;text-align:center;">
          <p style="margin:0;font-size:12px;color:#999;">This is an automated message from Academia HQ.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function heading(text: string) {
  return `<h1 style="margin:0 0 8px;font-size:22px;font-weight:800;color:#111;letter-spacing:-0.5px;">${text}</h1>`;
}

function paragraph(text: string) {
  return `<p style="margin:8px 0;font-size:15px;color:#444;line-height:1.6;">${text}</p>`;
}

function button(text: string, url: string) {
  return `<a href="${url}" style="display:inline-block;margin-top:20px;padding:12px 28px;background:linear-gradient(135deg,#7c3aed,#2563eb);color:#fff;text-decoration:none;border-radius:10px;font-size:14px;font-weight:600;">${text}</a>`;
}

function infoBox(rows: EmailRow) {
  const cells = rows
    .filter((row) => row.value !== undefined && row.value !== null && row.value !== "")
    .map((row) => `
      <tr>
        <td style="padding:8px 16px;font-size:13px;color:#666;font-weight:500;width:40%;">${escapeEmailHtml(row.label)}</td>
        <td style="padding:8px 16px;font-size:13px;color:#111;font-weight:600;">${escapeEmailHtml(row.value)}</td>
      </tr>`)
    .join("");
  return `<table style="width:100%;background:#f8f8fc;border-radius:10px;margin:16px 0;border-collapse:collapse;">${cells}</table>`;
}

export function renderRequestNotification(
  requestType: PublicRequestType,
  request: Record<string, unknown>,
): { subject: string; html: string } {
  const isRegistration = requestType === "school_registration";
  const details: EmailRow = isRegistration
    ? [
      { label: "Request Type", value: requestLabels[requestType] },
      { label: "School Name", value: request.school_name },
      { label: "Contact Person", value: request.contact_person },
      { label: "Email", value: request.email },
      { label: "Phone", value: request.phone },
      { label: "Address", value: request.address },
      { label: "Website", value: request.website },
      { label: "Submitted At", value: request.requested_at },
    ]
    : [
      { label: "Request Type", value: requestLabels[requestType] },
      { label: "School Name", value: request.school_name },
      { label: "Contact Person", value: request.contact_name },
      { label: "Email", value: request.email },
      { label: "Phone", value: request.phone },
      { label: "School Type", value: request.school_type },
      { label: "No. of Students", value: request.student_count },
      { label: "Location", value: request.location },
      {
        label: "Services Needed",
        value: Array.isArray(request.services_needed) ? request.services_needed.join(", ") : undefined,
      },
      { label: "Book Visit", value: request.book_visit === true ? "Yes" : request.book_visit === false ? "No" : undefined },
      { label: "Submitted At", value: request.created_at },
    ];
  const messageText = typeof request.message === "string" ? request.message.trim() : "";
  const message = messageText
    ? `<div style="background:#f8f8fc;border-radius:10px;padding:16px 20px;margin:12px 0;"><p style="margin:0 0 6px;font-size:12px;font-weight:600;color:#666;text-transform:uppercase;letter-spacing:0.5px;">Message</p><p style="margin:0;font-size:14px;color:#333;line-height:1.6;">${escapeEmailHtml(messageText).replace(/\r?\n/g, "<br>")}</p></div>`
    : "";
  const requestAction = isRegistration
    ? ""
    : `${button("View All Requests", "https://academiahq.pro/super-admin/implementation-requests")}
      ${paragraph('<span style="color:#999;font-size:13px;">Log in to the Super Admin panel to manage this request.</span>')}`;
  const html = baseTemplate(`
    ${heading(`New ${requestLabels[requestType]}`)}
    ${isRegistration
      ? paragraph("A school has submitted a school registration request on <strong>Academia HQ</strong>.")
      : paragraph("A school has submitted an implementation / demo request on <strong>Academia HQ</strong>.")}
    ${infoBox(details)}
    ${message}
    ${paragraph("Review this request in the Academia HQ Super Admin dashboard.")}
    ${requestAction}
  `);

  return { subject: requestSubjects[requestType], html };
}

export function renderImplementationConfirmation(request: Record<string, unknown>): string {
  const services = Array.isArray(request.services_needed)
    ? request.services_needed.join(", ")
    : "Not specified";
  return baseTemplate(`
    ${heading("Thank You for Reaching Out! 🎉")}
    ${paragraph(`Hi <strong>${escapeEmailHtml(request.contact_name)}</strong>, we've received your implementation request for <strong>${escapeEmailHtml(request.school_name)}</strong>.`)}
    ${paragraph("The Academia HQ team will review your request and reach out to you shortly to discuss next steps, scheduling, and how we can best support your school.")}
    ${infoBox([
      { label: "School", value: request.school_name },
      { label: "Services", value: services },
      { label: "Expected Response", value: "Within 24 – 48 hours" },
    ])}
    ${paragraph("While you wait, feel free to reach us directly via WhatsApp for faster assistance.")}
    <a href="https://wa.me/2349039580317" style="display:inline-block;margin-top:20px;padding:12px 28px;background:linear-gradient(135deg,#7c3aed,#2563eb);color:#fff;text-decoration:none;border-radius:10px;font-size:14px;font-weight:600;">Chat on WhatsApp</a>
    ${paragraph('<span style="color:#999;font-size:13px;">If you did not submit this request, please disregard this email.</span>')}
  `);
}

export function renderRegistrationConfirmation(request: Record<string, unknown>): string {
  return `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
      <h2>Registration Submitted Successfully</h2>
      <p>Dear <strong>${escapeEmailHtml(request.contact_person)}</strong>,</p>
      <p>Thank you for registering <strong>${escapeEmailHtml(request.school_name)}</strong> with Academia HQ.</p>
      <p>Your registration request has been submitted and is now pending review. Our team will verify your details and get back to you within 24-48 hours.</p>
      <div style="margin: 20px 0; padding: 15px; background-color: #f5f5f5; border-left: 4px solid #007bff;">
        <p><strong>Registration Details:</strong></p>
        <ul style="margin: 10px 0; padding-left: 20px;">
          <li>School Name: ${escapeEmailHtml(request.school_name)}</li>
          <li>Email: ${escapeEmailHtml(request.email)}</li>
          <li>Contact Person: ${escapeEmailHtml(request.contact_person)}</li>
          <li>Registration Reference: ${escapeEmailHtml(request.id)}</li>
          ${request.phone ? `<li>Phone: ${escapeEmailHtml(request.phone)}</li>` : ""}
        </ul>
      </div>
      <p>Once approved, you will receive credentials to set up your admin account and access your school's dashboard.</p>
      <p style="margin-top: 30px;">
        <strong>Questions?</strong> Contact us at <a href="mailto:support@academiahq.pro">support@academiahq.pro</a>
      </p>
      <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #ddd; font-size: 12px; color: #666;">
        <p>© 2026 Academia HQ. All rights reserved.</p>
      </div>
    </div>
  `;
}

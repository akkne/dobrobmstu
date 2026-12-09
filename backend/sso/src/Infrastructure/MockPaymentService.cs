using Sso.Application;
using Sso.Domain;

namespace Sso.Infrastructure;

public sealed class MockPaymentService(IdentityDatabase db) : IPaymentMail
{
    public void Enqueue(EmailAction action, string email, string token) =>
        db.MockPaymentMailbox.Add(new() { EmailActionId = action.Id, Recipient = email, Token = token });
}

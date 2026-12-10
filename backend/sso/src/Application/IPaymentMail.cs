using Sso.Domain;

namespace Sso.Application;

public interface IPaymentMail
{
    void Enqueue(EmailAction action, string email, string token);
}

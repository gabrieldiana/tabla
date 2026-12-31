import { BookingError } from "@/lib/data/repository";

type Tr = (en: string, am: string, ru: string) => string;

/** Plain-language message for a refused write. */
export function bookingErrorText(e: unknown, tr: Tr): string {
  if (e instanceof BookingError) {
    switch (e.code) {
      case "forbidden":
        return tr("This action is not allowed.", "Այս գործողությունը թույլատրված չէ։", "Это действие не разрешено.");
      case "email_taken":
        return tr("An account with this email already exists.", "Այս էլ. փոստով հաշիվ արդեն կա։", "Аккаунт с этой почтой уже существует.");
      case "invalid_slug":
        return tr("Please use a valid booking link name.", "Մուտքագրեք հղման վավեր անուն։", "Введите допустимое имя ссылки.");
      case "slug_taken":
        return tr("That link name is already taken. Choose another.", "Հղման այդ անունն արդեն օգտագործվում է։ Ընտրեք ուրիշը։", "Это имя ссылки уже занято. Выберите другое.");
      case "no_table":
        return tr("No free table for this party at that time.", "Այդ ժամին այս խմբի համար ազատ սեղան չկա։", "На это время нет свободного стола для такой компании.");
      case "full":
        return tr("No seats left for this party at that time.", "Այդ ժամին այս խմբի համար ազատ տեղ չկա։", "На это время нет свободных мест для такой компании.");
      case "conflict":
        return tr("That table is already taken at this time.", "Այդ սեղանն այս ժամին արդեն զբաղված է։", "Этот стол уже занят на это время.");
      case "invalid_phone":
        return tr("Please check the phone number.", "Ստուգեք հեռախոսահամարը։", "Проверьте номер телефона.");
      case "invalid_name":
        return tr("Please enter a name.", "Մուտքագրեք անունը։", "Введите имя.");
      case "closed":
        return tr("The restaurant is closed at that time.", "Ռեստորանն այդ ժամին փակ է։", "Ресторан в это время закрыт.");
      case "too_large":
        return tr("For larger groups please call the restaurant.", "Մեծ խմբերի համար զանգահարեք ռեստորան։", "Для больших компаний позвоните в ресторан.");
      case "past":
        return tr("This time has already passed.", "Այս ժամն արդեն անցել է։", "Это время уже прошло.");
      case "invalid_review":
        return tr("Please choose 1 to 5 stars.", "Ընտրեք 1-ից 5 աստղ։", "Выберите от 1 до 5 звёзд.");
      case "review_closed":
        return tr("This visit can no longer be reviewed.", "Այս այցն այլևս հնարավոր չէ գնահատել։", "Этот визит больше нельзя оценить.");
      case "invalid_code":
        return tr("That code is wrong or has expired. Request a new one.", "Կոդը սխալ է կամ ժամկետանց։ Խնդրեք նորը։", "Код неверный или устарел. Запросите новый.");
      case "phone_required":
        return tr("Add the guest's phone number to send them a message.", "Հաղորդագրություն ուղարկելու համար ավելացրեք հյուրի հեռախոսահամարը։", "Добавьте номер телефона гостя, чтобы отправить сообщение.");
      case "not_found":
        return tr("Not found — it may have been changed.", "Չի գտնվել․ հնարավոր է՝ փոփոխվել է։", "Не найдено — возможно, уже изменено.");
    }
  }
  return tr("Something went wrong. Please try again.", "Ինչ-որ բան սխալ գնաց։ Փորձեք կրկին։", "Что-то пошло не так. Попробуйте ещё раз.");
}
